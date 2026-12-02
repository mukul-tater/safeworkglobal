import DashboardLayout from "@/components/layout/DashboardLayout";
import { employerNavGroups, employerProfileMenu } from "@/config/employerNav";
import { useState, useEffect, useCallback } from 'react';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import AutoSaveStatus from "@/components/profile/AutoSaveStatus";
import { useAutoSave } from "@/hooks/useAutoSave";
import { saveCompanyProfilePartial } from "@/lib/autoSaveProfiles";
import { companyProfileSchema } from "@/lib/validations/profile";
import { validateSchema } from "@/lib/validations/common";

interface EmployerProfileData {
  company_name: string;
  company_registration: string;
  industry: string;
  company_size: string;
  website: string;
  bio: string;
}

export default function CompanyProfile() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formData, setFormData] = useState<EmployerProfileData>({
    company_name: '',
    company_registration: '',
    industry: '',
    company_size: '',
    website: '',
    bio: ''
  });

  const handleAutoSave = useCallback(
    async (data: EmployerProfileData) => {
      if (!user) return;
      await saveCompanyProfilePartial(user.id, data);
    },
    [user],
  );

  const { status: autoSaveStatus, markReady } = useAutoSave({
    data: formData,
    onSave: handleAutoSave,
    enabled: !loading && !!user,
  });

  useEffect(() => {
    loadCompanyProfile();
  }, [user]);

  const loadCompanyProfile = async () => {
    if (!user) return;

    try {
      setLoading(true);
      const { data, error } = await (supabase as any)
        .from('employer_profiles')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') throw error;

      if (data) {
        const next = {
          company_name: (data as any).company_name || '',
          company_registration: (data as any).company_registration || '',
          industry: (data as any).industry || '',
          company_size: (data as any).company_size || '',
          website: (data as any).website || '',
          bio: (data as any).bio || ''
        };
        setFormData(next);
        markReady(next);
      } else {
        markReady(formData);
      }
    } catch (error) {
      console.error('Error loading company profile:', error);
      toast.error('Failed to load company profile');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!user) return;

    const validation = validateSchema(companyProfileSchema, formData);
    if (!validation.success) {
      setFieldErrors(validation.errors);
      toast.error(Object.values(validation.errors)[0]);
      return;
    }
    setFieldErrors({});

    try {
      setSaving(true);
      await saveCompanyProfilePartial(user.id, validation.data as any);
      markReady(validation.data as any);
      toast.success("Company profile updated successfully!");
    } catch (error) {
      console.error('Error saving company profile:', error);
      toast.error("Failed to update company profile");
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (field: keyof EmployerProfileData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <DashboardLayout navGroups={employerNavGroups} portalLabel="Employer Portal" portalName="Employer Portal" profileMenuItems={employerProfileMenu}>
        <div className="mb-8 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
          <div>
            <h1 className="text-3xl font-bold mb-2">Company Profile & KYC</h1>
            <p className="text-muted-foreground">Manage your company information and verification status</p>
          </div>
          <AutoSaveStatus status={autoSaveStatus} />
        </div>

        <div className="max-w-3xl space-y-6">
          <div className="rounded-md border bg-muted/30 p-3 text-xs leading-relaxed">
            <strong>Employer data notice:</strong> We use your company name, registration, industry, size, website and contact profile to administer and verify the employer account, publish jobs and manage hiring. Candidate information is made available for applications to your jobs under the relevant employer access controls. You may submit privacy requests at <a href="/privacy/request" className="underline">our request page</a> and read the <a href="/privacy" className="underline">Privacy Notice</a>.
          </div>
          <Card className="p-6">
            <div className="flex items-start justify-between mb-2">
              <div>
                <h2 className="text-xl font-bold mb-1">Company profile</h2>
                <p className="text-sm text-muted-foreground">
                  Keep company details accurate. Document KYC upload will be added later — do not treat demo badges as verified.
                </p>
              </div>
              <Badge variant="secondary">Profile</Badge>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-xl font-bold mb-4">Company Information</h2>
            <div className="space-y-4">
              <div>
                <Label htmlFor="company_name">Company Name *</Label>
                <Input
                  id="company_name"
                  value={formData.company_name}
                  onChange={(e) => handleChange('company_name', e.target.value)}
                />
                {fieldErrors.company_name && (
                  <p className="text-sm text-destructive mt-1">{fieldErrors.company_name}</p>
                )}
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="company_registration">Registration Number</Label>
                  <Input
                    id="company_registration"
                    value={formData.company_registration}
                    onChange={(e) => handleChange('company_registration', e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="industry">Industry Type *</Label>
                  <Input
                    id="industry"
                    value={formData.industry}
                    onChange={(e) => handleChange('industry', e.target.value)}
                  />
                  {fieldErrors.industry && (
                    <p className="text-sm text-destructive mt-1">{fieldErrors.industry}</p>
                  )}
                </div>
              </div>
              <div>
                <Label htmlFor="company_size">Company Size *</Label>
                <Input
                  id="company_size"
                  value={formData.company_size}
                  onChange={(e) => handleChange('company_size', e.target.value)}
                  placeholder="e.g., 50-100 employees"
                />
                {fieldErrors.company_size && (
                  <p className="text-sm text-destructive mt-1">{fieldErrors.company_size}</p>
                )}
              </div>
              <div>
                <Label htmlFor="bio">Company Description</Label>
                <Textarea
                  id="bio"
                  rows={4}
                  placeholder="Tell us about your company..."
                  value={formData.bio}
                  onChange={(e) => handleChange('bio', e.target.value)}
                />
                {fieldErrors.bio && (
                  <p className="text-sm text-destructive mt-1">{fieldErrors.bio}</p>
                )}
              </div>
              <div>
                <Label htmlFor="website">Website</Label>
                <Input
                  id="website"
                  type="url"
                  placeholder="https://www.company.com"
                  value={formData.website}
                  onChange={(e) => handleChange('website', e.target.value)}
                />
                {fieldErrors.website && (
                  <p className="text-sm text-destructive mt-1">{fieldErrors.website}</p>
                )}
              </div>
            </div>
          </Card>

          <Button onClick={handleSave} className="w-full" disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
            Save Changes
          </Button>
        </div>
      </DashboardLayout>
  );
}
