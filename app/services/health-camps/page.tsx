import React from 'react';
import { Users } from 'lucide-react';
import { ServiceDetailLayout } from '@/components/ServiceDetailLayout';

export const metadata = {
  title: 'Health Camps — Community Screening & Prevention',
  description: 'Organized community and workplace health screening camps coordinated through AHCS.',
};

export default function HealthCampsPage() {
  return (
    <ServiceDetailLayout
      title="Health Camps"
      description="Preventive screening camps and community wellness drives organized for residential societies, schools, and workplaces."
      summary="Coordinate vitals screening, baseline health checkups, and optional AHCS identity onboarding for groups."
      availability="Scheduled by request with participating clinical teams based on city availability."
      heroImage="/images/service-health-camp.jpg"
      heroAlt="Community health screening camp with Indian doctors under canopy"
      icon={Users}
      highlights={[
        'Blood pressure & basic vitals screening',
        'Preventive health awareness consultations',
        'Optional consent-based AHCS enrollment desk',
        'Society, school & corporate camp coordination',
        'Clear referral guidance to nearby facilities',
        'Privacy-protected individual record summaries',
      ]}
      ctaLabel="Inquire for a Health Camp"
      ctaHref="/contact?inquiry=health-camp"
    />
  );
}
