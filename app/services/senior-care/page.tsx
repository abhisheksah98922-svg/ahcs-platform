import React from 'react';
import { Heart } from 'lucide-react';
import { ServiceDetailLayout } from '@/components/ServiceDetailLayout';

export const metadata = {
  title: 'Elderly Care — Supportive Care for Healthy Ageing',
  description: 'Ongoing geriatric support, caregiver coordination, and family visibility with explicit consent.',
};

export default function SeniorCarePage() {
  return (
    <ServiceDetailLayout
      title="Elderly Care"
      description="Compassionate care coordination designed to help older adults manage appointments, medications, and family support smoothly."
      summary="Organize senior health profiles, emergency contacts, and caregiver access with clear consent and audit trails."
      availability="Caregiver and geriatric support availability depends on participating providers in your city."
      heroImage="/images/service-elderly-care.jpg"
      heroAlt="Smiling elderly Indian woman with caring young caregiver"
      icon={Heart}
      highlights={[
        'Consent-based family & caregiver visibility',
        'Emergency contact quick-reference setup',
        'Organized medication & allergy lists',
        'Follow-up appointment coordination',
        'Home visit scheduling via enrolled teams',
        'Clear separation of adult medical privacy',
      ]}
      ctaLabel="Find Elderly Care"
      ctaHref="/find-care"
    />
  );
}
