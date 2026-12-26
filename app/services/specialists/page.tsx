import React from 'react';
import { Stethoscope } from 'lucide-react';
import { ServiceDetailLayout } from '@/components/ServiceDetailLayout';

export const metadata = {
  title: 'Doctor Consultation — In-Person & Coordinated Care',
  description: 'Connect with verified doctors and share selected medical history strictly with your consent.',
};

export default function SpecialistsPage() {
  return (
    <ServiceDetailLayout
      title="Doctor Consultation"
      description="In-person and coordinated medical consultations where you decide exactly which health records to share with your doctor."
      summary="Link your visit notes, prescriptions, and follow-ups inside your private AHCS portal across participating clinics."
      availability="Consultation slots appear once licensed physicians and clinics complete verification in your area."
      heroImage="/images/doctor-consult.jpg"
      heroAlt="Indian doctor consulting warmly with patients"
      icon={Stethoscope}
      highlights={[
        'Consent-gated access to selected records',
        'Time-limited sharing with instant revocation',
        'Organized consultation summaries & prescriptions',
        'Specialty referral coordination across facilities',
        'No automatic exposure of unrelated history',
        'Transparent audit trail of provider access',
      ]}
      ctaLabel="Find a Clinic or Doctor"
      ctaHref="/find-care?category=CLINIC"
    />
  );
}
