import React from 'react';
import { Video } from 'lucide-react';
import { ServiceDetailLayout } from '@/components/ServiceDetailLayout';

export const metadata = {
  title: 'Teleconsultation — Consult a Doctor Online',
  description: 'Remote consultation coordination linked with your private AHCS health record vault.',
};

export default function TelemedicinePage() {
  return (
    <ServiceDetailLayout
      title="Teleconsultation"
      description="Coordinate remote consultations with verified healthcare practitioners without losing track of past prescriptions or reports."
      summary="Share selected medical documents ahead of your call and keep follow-up advice organized in your private account."
      availability="Live video consultation scheduling activates as participating telehealth providers are onboarded."
      heroImage="/images/service-telemedicine.jpg"
      heroAlt="Doctor conducting a remote video teleconsultation on a laptop"
      icon={Video}
      highlights={[
        'Convenient remote follow-up coordination',
        'Consent-controlled pre-visit report sharing',
        'Centralized prescription storage',
        'Follow-up reminders inside member portal',
        'Suitable for non-emergency consultations only',
        'Call 108 or 112 immediately for emergencies',
      ]}
      ctaLabel="Explore Available Providers"
      ctaHref="/find-care"
    />
  );
}
