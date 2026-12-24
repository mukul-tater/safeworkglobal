-- Server-side aggregates for the admin analytics pages (Investor Dashboard,
-- Reports & Analytics, eMitra Analytics). The pages previously selected whole
-- tables into the browser, which the PostgREST row cap silently truncated, and
-- read revenue from the unused `payments` table.
--
-- Revenue is assessment fees: worker_assessment_payments rows with
-- status = 'paid', summing the stored charged `amount` and bucketing by
-- `paid_at`. Nothing is recomputed from job prices.
--
-- Monthly buckets use India time (Asia/Kolkata).

-- ---------------------------------------------------------------------------
-- Platform metrics: totals, rolling-window comparisons, monthly series,
-- application status breakdown, hiring funnel and geography.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_platform_metrics(p_months integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_tz constant text := 'Asia/Kolkata';
  v_months integer := least(greatest(coalesce(p_months, 12), 1), 36);
  v_now timestamptz := now();
  v_cur_month timestamp;
  v_start_month timestamp;
  v_start_ts timestamptz;
  v_prev_month_ts timestamptz;
  v_cur_month_ts timestamptz;
  v_totals jsonb;
  v_fees jsonb;
  v_signups jsonb;
  v_series jsonb;
  v_status jsonb;
  v_funnel jsonb;
  v_geography jsonb;
  v_jobs_by_country jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  v_cur_month := date_trunc('month', v_now AT TIME ZONE v_tz);
  v_start_month := v_cur_month - make_interval(months => v_months - 1);
  v_start_ts := v_start_month AT TIME ZONE v_tz;
  v_cur_month_ts := v_cur_month AT TIME ZONE v_tz;
  v_prev_month_ts := (v_cur_month - interval '1 month') AT TIME ZONE v_tz;

  -- Totals ------------------------------------------------------------------
  SELECT jsonb_build_object(
    'workers', (SELECT count(*) FROM public.worker_profiles),
    'employers', (SELECT count(*) FROM public.employer_profiles),
    'jobs', (SELECT count(*) FROM public.jobs),
    'jobs_active', (SELECT count(*) FROM public.jobs WHERE status = 'ACTIVE'),
    'countries', (SELECT count(DISTINCT btrim(country)) FROM public.jobs
                  WHERE nullif(btrim(country), '') IS NOT NULL),
    'applications', (SELECT count(*) FROM public.job_applications),
    'applications_hired', (SELECT count(*) FROM public.job_applications
                           WHERE status IN ('HIRED', 'APPROVED')),
    'deployed', (SELECT count(*) FROM public.worker_verification WHERE deployed_at IS NOT NULL),
    'pending_background_checks', (SELECT count(*) FROM public.background_verifications
                                  WHERE status = 'pending')
  ) INTO v_totals;

  -- Assessment fees -----------------------------------------------------------
  SELECT jsonb_build_object(
    'total', coalesce(sum(p.amount), 0),
    'payments', count(*),
    'last_30_days', coalesce(sum(p.amount) FILTER (WHERE p.paid_at >= v_now - interval '30 days'), 0),
    'previous_30_days', coalesce(sum(p.amount) FILTER (
      WHERE p.paid_at >= v_now - interval '60 days' AND p.paid_at < v_now - interval '30 days'), 0),
    'this_month', coalesce(sum(p.amount) FILTER (WHERE p.paid_at >= v_cur_month_ts), 0),
    'previous_month', coalesce(sum(p.amount) FILTER (
      WHERE p.paid_at >= v_prev_month_ts AND p.paid_at < v_cur_month_ts), 0),
    'currencies', coalesce(to_jsonb(array_agg(DISTINCT p.currency)), '[]'::jsonb)
  ) INTO v_fees
  FROM public.worker_assessment_payments p
  WHERE p.status = 'paid' AND p.paid_at IS NOT NULL;

  -- New profiles: last 30 days vs the 30 days before ---------------------------
  SELECT jsonb_build_object(
    'last_30_days', count(*) FILTER (WHERE u.created_at >= v_now - interval '30 days'),
    'previous_30_days', count(*) FILTER (
      WHERE u.created_at >= v_now - interval '60 days' AND u.created_at < v_now - interval '30 days')
  ) INTO v_signups
  FROM (
    SELECT created_at FROM public.worker_profiles WHERE created_at >= v_now - interval '60 days'
    UNION ALL
    SELECT created_at FROM public.employer_profiles WHERE created_at >= v_now - interval '60 days'
  ) u;

  -- Monthly series ---------------------------------------------------------------
  WITH months AS (
    SELECT generate_series(v_start_month, v_cur_month, interval '1 month') AS m
  ),
  fees AS (
    SELECT date_trunc('month', p.paid_at AT TIME ZONE v_tz) AS m, sum(p.amount) AS amt, count(*) AS cnt
    FROM public.worker_assessment_payments p
    WHERE p.status = 'paid' AND p.paid_at >= v_start_ts
    GROUP BY 1
  ),
  workers AS (
    SELECT date_trunc('month', w.created_at AT TIME ZONE v_tz) AS m, count(*) AS cnt
    FROM public.worker_profiles w
    WHERE w.created_at >= v_start_ts
    GROUP BY 1
  ),
  employers AS (
    SELECT date_trunc('month', e.created_at AT TIME ZONE v_tz) AS m, count(*) AS cnt
    FROM public.employer_profiles e
    WHERE e.created_at >= v_start_ts
    GROUP BY 1
  ),
  jobs_posted AS (
    SELECT date_trunc('month', coalesce(j.posted_at, j.created_at) AT TIME ZONE v_tz) AS m, count(*) AS cnt
    FROM public.jobs j
    WHERE coalesce(j.posted_at, j.created_at) >= v_start_ts
    GROUP BY 1
  ),
  apps AS (
    SELECT date_trunc('month', a.applied_at AT TIME ZONE v_tz) AS m,
           count(*) AS cnt,
           count(*) FILTER (WHERE a.status IN ('HIRED', 'APPROVED')) AS hired
    FROM public.job_applications a
    WHERE a.applied_at >= v_start_ts
    GROUP BY 1
  ),
  deployed AS (
    SELECT date_trunc('month', wv.deployed_at AT TIME ZONE v_tz) AS m, count(*) AS cnt
    FROM public.worker_verification wv
    WHERE wv.deployed_at >= v_start_ts
    GROUP BY 1
  )
  SELECT jsonb_agg(jsonb_build_object(
    'month', to_char(mo.m, 'YYYY-MM'),
    'fees', coalesce(f.amt, 0),
    'fee_payments', coalesce(f.cnt, 0),
    'worker_signups', coalesce(w.cnt, 0),
    'employer_signups', coalesce(e.cnt, 0),
    'jobs_posted', coalesce(jp.cnt, 0),
    'applications', coalesce(ap.cnt, 0),
    'hires', coalesce(ap.hired, 0),
    'deployed', coalesce(d.cnt, 0)
  ) ORDER BY mo.m)
  INTO v_series
  FROM months mo
  LEFT JOIN fees f ON f.m = mo.m
  LEFT JOIN workers w ON w.m = mo.m
  LEFT JOIN employers e ON e.m = mo.m
  LEFT JOIN jobs_posted jp ON jp.m = mo.m
  LEFT JOIN apps ap ON ap.m = mo.m
  LEFT JOIN deployed d ON d.m = mo.m;

  -- Application status breakdown ---------------------------------------------
  SELECT coalesce(jsonb_agg(jsonb_build_object('status', s.status, 'count', s.cnt) ORDER BY s.cnt DESC, s.status), '[]'::jsonb)
  INTO v_status
  FROM (
    SELECT a.status, count(*) AS cnt FROM public.job_applications a GROUP BY a.status
  ) s;

  -- Hiring funnel by each application's current status ------------------------
  SELECT jsonb_build_object(
    'applied', count(*),
    'interviewed', count(*) FILTER (WHERE a.status IN ('INTERVIEWED', 'OFFERED', 'APPROVED', 'HIRED')),
    'offered', count(*) FILTER (WHERE a.status IN ('OFFERED', 'APPROVED', 'HIRED')),
    'hired', count(*) FILTER (WHERE a.status IN ('APPROVED', 'HIRED'))
  ) INTO v_funnel
  FROM public.job_applications a;

  -- Geography: jobs by job country, workers by profile country -----------------
  SELECT coalesce(jsonb_agg(jsonb_build_object('country', g.country, 'jobs', g.jobs, 'workers', g.workers)
                            ORDER BY g.jobs + g.workers DESC, g.country), '[]'::jsonb)
  INTO v_geography
  FROM (
    SELECT coalesce(jc.country, wc.country) AS country,
           coalesce(jc.cnt, 0) AS jobs,
           coalesce(wc.cnt, 0) AS workers
    FROM (
      SELECT btrim(j.country) AS country, count(*) AS cnt
      FROM public.jobs j
      WHERE nullif(btrim(j.country), '') IS NOT NULL
      GROUP BY 1
    ) jc
    FULL JOIN (
      SELECT btrim(wp.country) AS country, count(*) AS cnt
      FROM public.worker_profiles wp
      WHERE nullif(btrim(wp.country), '') IS NOT NULL
      GROUP BY 1
    ) wc ON wc.country = jc.country
    ORDER BY coalesce(jc.cnt, 0) + coalesce(wc.cnt, 0) DESC, 1
    LIMIT 8
  ) g;

  SELECT coalesce(jsonb_agg(jsonb_build_object('country', c.country, 'jobs', c.cnt) ORDER BY c.cnt DESC, c.country), '[]'::jsonb)
  INTO v_jobs_by_country
  FROM (
    SELECT btrim(j.country) AS country, count(*) AS cnt
    FROM public.jobs j
    WHERE nullif(btrim(j.country), '') IS NOT NULL
    GROUP BY 1
    ORDER BY 2 DESC, 1
    LIMIT 10
  ) c;

  RETURN jsonb_build_object(
    'generated_at', v_now,
    'months', v_months,
    'timezone', v_tz,
    'totals', v_totals,
    'fees', v_fees,
    'signups', v_signups,
    'series', coalesce(v_series, '[]'::jsonb),
    'application_status', v_status,
    'funnel', v_funnel,
    'geography', v_geography,
    'jobs_by_country', v_jobs_by_country
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- eMitra network metrics: partner and worker counts by status, reward and
-- withdrawal totals.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_emitra_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_partners jsonb;
  v_workers jsonb;
  v_rewards jsonb;
  v_withdrawals jsonb;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::app_role) THEN
    RAISE EXCEPTION 'Admin access is required.' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'total', count(*),
    'pending', count(*) FILTER (WHERE pp.status IN ('applied', 'under_review')),
    'approved', count(*) FILTER (WHERE pp.status IN ('approved', 'active')),
    'suspended', count(*) FILTER (WHERE pp.status = 'suspended'),
    'rejected', count(*) FILTER (WHERE pp.status = 'rejected')
  ) INTO v_partners
  FROM public.partner_profiles pp;

  SELECT jsonb_build_object(
    'total', count(*),
    'pending', count(*) FILTER (WHERE wp.review_status = 'pending'),
    'approved', count(*) FILTER (WHERE wp.review_status = 'approved'),
    'rejected', count(*) FILTER (WHERE wp.review_status = 'rejected')
  ) INTO v_workers
  FROM public.worker_profiles wp
  WHERE wp.source_type = 'emitra';

  SELECT jsonb_build_object(
    'generated', coalesce(sum(r.amount), 0),
    'outstanding', coalesce(sum(r.amount) FILTER (WHERE r.status = 'available'), 0)
  ) INTO v_rewards
  FROM public.reward_transactions r;

  SELECT jsonb_build_object(
    'paid', coalesce(sum(w.amount) FILTER (WHERE w.status = 'paid'), 0),
    'pending', coalesce(sum(w.amount) FILTER (WHERE w.status = 'pending'), 0)
  ) INTO v_withdrawals
  FROM public.withdrawal_requests w;

  RETURN jsonb_build_object(
    'generated_at', now(),
    'partners', v_partners,
    'workers', v_workers,
    'rewards', v_rewards,
    'withdrawals', v_withdrawals
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_platform_metrics(integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_emitra_metrics() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.admin_platform_metrics(integer),
  public.admin_emitra_metrics()
TO authenticated, service_role;
