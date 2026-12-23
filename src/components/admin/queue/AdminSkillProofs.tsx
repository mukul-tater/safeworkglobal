import SkillMediaGallery from '@/components/worker/SkillMediaGallery';
import type { WorkerSkillWithMedia } from '@/lib/workerSkillMedia';
import { fmt } from './format';

export default function AdminSkillProofs({
  skills,
  primarySkill,
  submittedAt,
}: {
  skills: WorkerSkillWithMedia[];
  primarySkill?: string | null;
  submittedAt?: string | null;
}) {
  const ordered = [...skills].sort((a, b) => {
    const aPri = a.skill_name === primarySkill ? 0 : 1;
    const bPri = b.skill_name === primarySkill ? 0 : 1;
    if (aPri !== bPri) return aPri - bPri;
    return Number(b.media.length > 0) - Number(a.media.length > 0);
  });
  const withMedia = ordered.filter((s) => s.media.length > 0);
  const photoCount = withMedia.reduce(
    (n, s) => n + s.media.filter((m) => m.media_type === 'photo').length,
    0,
  );
  const videoCount = withMedia.reduce(
    (n, s) => n + s.media.filter((m) => m.media_type === 'video').length,
    0,
  );

  return (
    <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs font-semibold">Skill proof</p>
        <p className="text-xs text-muted-foreground">
          {photoCount} photo{photoCount === 1 ? '' : 's'} · {videoCount} video
          {videoCount === 1 ? '' : 's'}
          {submittedAt ? ` · ${fmt(submittedAt)}` : ''}
        </p>
      </div>
      {withMedia.length === 0 ? (
        <p className="text-xs text-amber-700">
          No work photos or videos uploaded yet.
        </p>
      ) : (
        withMedia.map((skill) => (
          <div key={skill.id} className="space-y-1.5">
            <p className="text-xs font-medium">
              {skill.skill_name}
              {skill.years_of_experience
                ? ` · ${skill.years_of_experience} yr${skill.years_of_experience === 1 ? '' : 's'}`
                : ''}
            </p>
            <SkillMediaGallery
              items={skill.media}
              label={skill.skill_name}
              thumbnailPhotoClassName="h-24 w-24"
              thumbnailVideoClassName="h-24 w-36"
            />
          </div>
        ))
      )}
    </div>
  );
}
