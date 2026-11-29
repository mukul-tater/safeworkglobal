/**
 * SSVN / ITI / SRN / generic partner registration form.
 * Canonical paths: /partner/register-ssvn, /partner/register-iti, /partner/register-srn, /partner/register-consultant
 */
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, Lock } from "lucide-react";
import IndiaLocationFields from "@/components/IndiaLocationFields";
import { partnerAuthEmailFromMobile, displayableEmail } from "@/lib/workerAuthEmail";
import { signupIdentityError } from "@/lib/authContinue";
import {
  devPortalAuthEmail,
  devReleaseOtherPortalSession,
  devStoredPhone,
  isDevSharedMobileEnabled,
} from "@/lib/devSharedMobile";
import { createPhoneVerifiedPartnerAccount } from "@/lib/phoneVerifiedAccount";
import { passwordSignupIssue, sanitizePasswordInput, PASSWORD_HINT } from "@/lib/validations/password";
import { lockedPartnerFromPath } from "@/modules/partner/config/partnerPortalRoutes";
import { getPartnerSignupOption } from "@/modules/partner/config/partnerSignupOptions";
import type { AuthContinueLocationState } from "@/lib/authContinue";
import AuthSplitLayout from "@/components/AuthSplitLayout";
import FormStepPills from "@/components/FormStepPills";
import { cn } from "@/lib/utils";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  useFirebasePhoneOtp,
  WORKER_OTP_RECAPTCHA_BTN_ID,
} from "@/modules/worker-registration/hooks/useFirebasePhoneOtp";
import DevOtpHint from "@/components/DevOtpHint";
import { getFirebaseAuth } from "@/lib/firebase";
import { signOut as firebaseSignOut } from "firebase/auth";

interface PartnerType {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export default function PartnerRegisterLegacy() {
  const { user, isAuthenticated, role, assignRole, refreshProfile, refreshRole } = useAuth();
  const navigate = useNavigate();
  const { pathname, state: locationState } = useLocation();
  const continuePrefill = (locationState || {}) as AuthContinueLocationState;
  const portal = lockedPartnerFromPath(pathname);
  const lockedTypeCode = portal?.code ?? null;
  const loginPath = portal?.loginPath ?? "/partner/ssvn/login";
  const heading = portal?.heading ?? "Partner Registration";
  const subtitle = portal?.subtitle ?? "Join the SafeWork Global partner network";
  const signInLabel = portal?.signInLabel ?? "Partner sign in";
  const [types, setTypes] = useState<PartnerType[]>([]);
  const firebaseOtp = useFirebasePhoneOtp();
  const [saving, setSaving] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otp, setOtp] = useState("");
  const [otpStep, setOtpStep] = useState(false);
  const [mobileVerified, setMobileVerified] = useState(false);
  const [firebaseIdToken, setFirebaseIdToken] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [privacyNoticeAccepted, setPrivacyNoticeAccepted] = useState(false);
  const [form, setForm] = useState({
    partner_type_id: "",
    company_name: "",
    owner_name: "",
    mobile: continuePrefill.mobile || "",
    email: continuePrefill.email || "",
    password: "",
    confirmPassword: "",
    state: "",
    district: "",
    city: "",
    address: "",
    pincode: "",
    pan: "",
    gst: "",
    account_holder: "",
    account_number: "",
    ifsc: "",
    upi: "",
  });

  useEffect(() => {
    if (!portal) return;
    const option = getPartnerSignupOption(portal.code);
    if (option && option.status !== "live") {
      navigate("/partner/register", { replace: true });
    }
  }, [portal, navigate]);

  useEffect(() => {
    (supabase as any)
      .from("partner_types")
      .select("id, code, name, description")
      .eq("active", true)
      .order("sort_order")
      .then(({ data }: any) => {
        const list = (data ?? []) as PartnerType[];
        const filtered = lockedTypeCode
          ? list.filter((t) => t.code === lockedTypeCode)
          : list;
        setTypes(filtered.length ? filtered : list);
        if (lockedTypeCode) {
          const locked = list.find((t) => t.code === lockedTypeCode);
          if (locked) setForm((f) => ({ ...f, partner_type_id: locked.id }));
        }
      });
  }, [lockedTypeCode]);

  useEffect(() => {
    if (user?.email && !form.email) {
      setForm((f) => ({ ...f, email: displayableEmail(user.email) || "" }));
    }
  }, [user]); // eslint-disable-line

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const ensureAuthenticated = async (): Promise<string> => {
    const digits = form.mobile.replace(/\D/g, "");
    const devSsvn = isDevSharedMobileEnabled() && portal?.code === "SSVN";
    if (devSsvn) {
      await devReleaseOtherPortalSession("ssvn", digits);
      const {
        data: { user: current },
      } = await supabase.auth.getUser();
      if (current?.email?.toLowerCase() === devPortalAuthEmail("ssvn", digits)) {
        return current.id;
      }
    } else if (isAuthenticated && user?.id) {
      if (role && role !== "partner") {
        throw new Error(
          "This account is already registered. Sign out and use a different email and mobile number.",
        );
      }
      return user.id;
    }

    if (!/^[6-9]\d{9}$/.test(digits)) {
      throw new Error("Enter a valid 10-digit mobile number");
    }
    if (!form.email.trim() && !digits) {
      throw new Error("Email or mobile is required to create your login");
    }
    const passwordIssue = passwordSignupIssue(form.password);
    if (passwordIssue) {
      throw new Error(passwordIssue);
    }
    if (form.password !== form.confirmPassword) {
      throw new Error("Passwords do not match");
    }

    const taken = await signupIdentityError({
      role: "partner",
      email: form.email,
      mobile: digits,
      devPortal: devSsvn ? "ssvn" : undefined,
    });
    if (taken) throw new Error(taken);

    if (!firebaseIdToken) {
      throw new Error("Verify your mobile number with SMS OTP first");
    }

    const authEmail = (
      devSsvn ? devPortalAuthEmail("ssvn", digits) : form.email.trim() || partnerAuthEmailFromMobile(digits)
    ).toLowerCase();
    const storedPhone = devSsvn ? devStoredPhone("ssvn", digits) : digits;
    await createPhoneVerifiedPartnerAccount({
      email: authEmail,
      password: form.password,
      fullName: form.owner_name || form.company_name,
      mobile: storedPhone,
      idToken: firebaseIdToken,
    });

    const { data: signedIn, error: signInErr } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: form.password,
    });
    if (!signedIn.session) {
      if (signInErr && /email not confirmed/i.test(signInErr.message)) {
        await new Promise((r) => setTimeout(r, 700));
        const retry = await supabase.auth.signInWithPassword({
          email: authEmail,
          password: form.password,
        });
        if (!retry.data.session) {
          throw new Error(
            "Account created but sign-in failed. Confirm email if required, then sign in and finish registration.",
          );
        }
      } else if (signInErr) {
        throw new Error(signInErr.message);
      } else {
        throw new Error("Account created but sign-in failed. Sign in and finish registration.");
      }
    }

    await refreshProfile();
    await refreshRole();
    const { data: { user: after } } = await supabase.auth.getUser();
    if (!after?.id) throw new Error("Authentication failed after signup");
    await assignRole("partner").catch(() => {});
    await (supabase as any)
      .from("profiles")
      .update({
        phone: devSsvn ? devStoredPhone("ssvn", digits) : digits,
        full_name: form.owner_name || form.company_name,
        mobile_verified: true,
      })
      .eq("id", after.id);
    return after.id;
  };

  const requestOtp = async () => {
    const digits = form.mobile.replace(/\D/g, "");
    if (!/^[6-9]\d{9}$/.test(digits)) {
      toast.error("Enter a valid 10-digit mobile number");
      return;
    }
    if (!firebaseOtp.isAvailable) {
      toast.error("SMS verification is not available right now. Please contact support.");
      return;
    }
    setOtpBusy(true);
    try {
      const taken = await signupIdentityError({
        role: "partner",
        email: form.email,
        mobile: digits,
        devPortal: portal?.code === "SSVN" ? "ssvn" : undefined,
      });
      if (taken) {
        toast.error(taken);
        return;
      }
      await firebaseOtp.sendOtp(digits);
      setOtpStep(true);
      setOtp("");
      setMobileVerified(false);
      toast.success(`Verification code sent to +91 ${digits}`);
    } catch (e) {
      firebaseOtp.clearVerifierOnly();
      toast.error(e instanceof Error ? e.message : "Failed to send OTP");
    } finally {
      setOtpBusy(false);
    }
  };

  const confirmOtp = async () => {
    if (otp.length !== 6) {
      toast.error("Enter the 6-digit OTP");
      return;
    }
    setOtpBusy(true);
    try {
      const idToken = await firebaseOtp.verifyOtp(otp);
      setFirebaseIdToken(idToken);
      try {
        if (!firebaseOtp.devBypass) await firebaseSignOut(getFirebaseAuth());
      } catch {
        /* ignore */
      }
      setMobileVerified(true);
      setOtpStep(false);
      toast.success("Mobile verified");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Invalid OTP");
    } finally {
      setOtpBusy(false);
    }
  };

  const submit = async () => {
    if (!privacyNoticeAccepted) {
      toast.error("Review and acknowledge the partner privacy notice before continuing");
      return;
    }
    if (!form.partner_type_id || !form.company_name || !form.mobile) {
      toast.error("Fill required fields (company, mobile, partner type)");
      return;
    }
    if (!mobileVerified) {
      toast.error("Verify your mobile number with OTP first");
      return;
    }
    setSaving(true);
    try {
      const userId = await ensureAuthenticated();
      await assignRole("partner").catch(() => {});

      const digits = form.mobile.replace(/\D/g, "");
      const storedPhone =
        isDevSharedMobileEnabled() && portal?.code === "SSVN" ? devStoredPhone("ssvn", digits) : digits;
      await (supabase as any)
        .from("profiles")
        .update({ phone: storedPhone, mobile_verified: true })
        .eq("id", userId);

      const { data: partner, error } = await (supabase as any)
        .from("partners")
        .insert({
          user_id: userId,
          partner_type_id: form.partner_type_id,
          status: "pending",
          state: form.state || null,
          district: form.district || null,
          city: form.city || null,
        })
        .select()
        .single();
      if (error) throw error;

      const { error: pe } = await (supabase as any)
        .from("partner_profiles_ext")
        .insert({
          partner_id: partner.id,
          company_name: form.company_name,
          owner_name: form.owner_name || null,
          mobile: storedPhone,
          email: isDevSharedMobileEnabled() && portal?.code === "SSVN" ? null : form.email || null,
          address: form.address || null,
          pincode: form.pincode || null,
          pan: form.pan || null,
          gst: form.gst || null,
          partner_privacy_notice_version: "partner-privacy-notice-2026-11-29-v1",
          partner_privacy_notice_accepted_at: new Date().toISOString(),
          bank: {
            holder: form.account_holder || null,
            account: form.account_number || null,
            ifsc: form.ifsc || null,
          },
          upi: form.upi || null,
        });
      if (pe) throw pe;

      await (supabase as any).from("partner_wallets").insert({ partner_id: partner.id });

      toast.success("Registration submitted — awaiting admin approval");
      navigate("/partner/pending", { replace: true });
    } catch (e: any) {
      toast.error(e.message ?? "Registration failed");
    } finally {
      setSaving(false);
    }
  };

  const PortalIcon = portal?.Icon;

  return (
    <AuthSplitLayout
      audience="partner"
      activeStep={1}
      maxWidthClassName="max-w-[520px]"
      centerVertically={false}
    >
      <div className="mb-5">
        <FormStepPills
          current={2}
          total={3}
          maxReachable={2}
          onSelect={(n) => {
            if (n === 1) navigate("/partner/register");
          }}
        />
        <h2 className="font-heading text-xl font-bold tracking-tight text-foreground sm:text-[1.35rem]">
          {heading}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>

      <div className="space-y-5">
        <div className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
          <strong>Partner data notice:</strong> We use owner and contact details, business/location information, PAN/GST and payout details you provide to verify and administer your partner account, attribute referrals, calculate payouts, prevent misuse and meet legal requirements. Relevant information may be accessed by SafeWork staff and providers supporting those purposes. For access, correction, erasure or consent requests, use our <Link className="underline" to="/privacy/request">privacy request page</Link> or read the <Link className="underline" to="/privacy">Privacy Notice</Link>.
        </div>
        <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
          <input type="checkbox" className="mt-0.5" checked={privacyNoticeAccepted} onChange={(event) => setPrivacyNoticeAccepted(event.target.checked)} />
          <span>I have read and understood the Partner data notice and Privacy Notice.</span>
        </label>
        {lockedTypeCode && portal && PortalIcon ? (
          <div className="flex items-center gap-2.5 rounded-xl border border-border/60 bg-muted/40 px-3 py-2.5">
            <div className={cn("rounded-lg p-1.5", portal.accentClass)}>
              <PortalIcon className="h-4 w-4" />
            </div>
            <span className="min-w-0 truncate text-sm font-semibold">{portal.typeLabel}</span>
            <Link
              to="/partner/register"
              className="ml-auto shrink-0 text-xs font-medium text-primary hover:underline"
            >
              Change type
            </Link>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label>Partner type</Label>
            <Select
              value={form.partner_type_id}
              onValueChange={(v) => set("partner_type_id", v)}
            >
              <SelectTrigger className="h-11">
                <SelectValue placeholder="Select partner type" />
              </SelectTrigger>
              <SelectContent>
                {types.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    <div>
                      <div className="font-medium">{t.name}</div>
                      {t.description && (
                        <div className="text-xs text-muted-foreground">{t.description}</div>
                      )}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{portal?.orgNameLabel ?? "Company / Center Name *"}</Label>
            <Input
              className="h-11"
              value={form.company_name}
              onChange={(e) => set("company_name", e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Owner name</Label>
            <Input className="h-11" value={form.owner_name} onChange={(e) => set("owner_name", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Mobile *</Label>
            <div className="flex gap-2">
              <Input
                className="h-11"
                inputMode="numeric"
                maxLength={10}
                value={form.mobile}
                onChange={(e) => {
                  set("mobile", e.target.value.replace(/\D/g, ""));
                  setMobileVerified(false);
                  setOtpStep(false);
                }}
                disabled={mobileVerified}
              />
              <Button
                id={WORKER_OTP_RECAPTCHA_BTN_ID}
                type="button"
                variant={mobileVerified ? "outline" : "default"}
                className="h-11 shrink-0"
                disabled={otpBusy || mobileVerified}
                onClick={() => void requestOtp()}
              >
                {otpBusy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                {mobileVerified ? "Verified" : "Send OTP"}
              </Button>
            </div>
            {otpStep && !mobileVerified && (
              <div className="space-y-2 pt-1">
                <DevOtpHint />
                <div className="flex flex-wrap items-center gap-2">
                  <InputOTP maxLength={6} value={otp} onChange={setOtp}>
                    <InputOTPGroup>
                      <InputOTPSlot index={0} />
                      <InputOTPSlot index={1} />
                      <InputOTPSlot index={2} />
                      <InputOTPSlot index={3} />
                      <InputOTPSlot index={4} />
                      <InputOTPSlot index={5} />
                    </InputOTPGroup>
                  </InputOTP>
                  <Button type="button" size="sm" disabled={otpBusy || otp.length !== 6} onClick={() => void confirmOtp()}>
                    Verify
                  </Button>
                </div>
              </div>
            )}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Email {!isAuthenticated ? "(recommended)" : ""}</Label>
            <Input
              className="h-11"
              type="email"
              value={form.email}
              onChange={(e) => set("email", e.target.value)}
            />
          </div>
        </section>

        {!isAuthenticated && (
          <section className="space-y-3 rounded-xl border border-border/60 bg-muted/30 p-4">
            <div>
              <h3 className="text-sm font-semibold">Create login</h3>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Set a password for this account. After approval, sign in at{" "}
                <Link to={loginPath} className="font-medium text-primary hover:underline">
                  {signInLabel}
                </Link>
                .
              </p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Password *</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => set("password", sanitizePasswordInput(e.target.value))}
                    className="h-11 pl-10 pr-9"
                    placeholder={PASSWORD_HINT}
                  />
                  <button
                    type="button"
                    data-inline
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Confirm *</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    type={showConfirmPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={(e) => set("confirmPassword", sanitizePasswordInput(e.target.value))}
                    className="h-11 pl-10 pr-9"
                    placeholder="Re-enter"
                  />
                  <button
                    type="button"
                    data-inline
                    onClick={() => setShowConfirmPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <IndiaLocationFields
            className="contents"
            cityLabel="City"
            value={{
              state: form.state,
              district: form.district,
              city: form.city,
              pincode: form.pincode,
            }}
            onChange={(loc) =>
              setForm((f) => ({
                ...f,
                state: loc.state,
                district: loc.district,
                city: loc.city,
                pincode: loc.pincode,
              }))
            }
          />
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Address</Label>
            <Textarea value={form.address} onChange={(e) => set("address", e.target.value)} rows={2} />
          </div>
        </section>

        <section className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>PAN</Label>
            <Input
              className="h-11"
              value={form.pan}
              onChange={(e) => set("pan", e.target.value.toUpperCase())}
            />
          </div>
          <div className="space-y-1.5">
            <Label>GST</Label>
            <Input
              className="h-11"
              value={form.gst}
              onChange={(e) => set("gst", e.target.value.toUpperCase())}
            />
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Bank / payout</h3>
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Account holder</Label>
              <Input
                className="h-11"
                value={form.account_holder}
                onChange={(e) => set("account_holder", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Account number</Label>
              <Input
                className="h-11"
                value={form.account_number}
                onChange={(e) => set("account_number", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>IFSC</Label>
              <Input
                className="h-11"
                value={form.ifsc}
                onChange={(e) => set("ifsc", e.target.value.toUpperCase())}
              />
            </div>
            <div className="space-y-1.5">
              <Label>UPI ID</Label>
              <Input className="h-11" value={form.upi} onChange={(e) => set("upi", e.target.value)} />
            </div>
          </div>
        </section>

        <Button
          onClick={submit}
          disabled={saving}
          className="h-11 w-full bg-gradient-to-r from-primary to-info font-semibold text-white hover:opacity-95"
        >
          {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {saving ? "Submitting…" : "Submit registration"}
        </Button>

        <p className="pt-1 text-center text-sm text-muted-foreground">
          Already started? Continue from the same mobile or email on the{" "}
          <Link to={loginPath} className="font-medium text-primary hover:underline">
            {portal?.typeLabel ?? "partner"} continue
          </Link>
          {" "}page.
        </p>
      </div>
    </AuthSplitLayout>
  );
}
