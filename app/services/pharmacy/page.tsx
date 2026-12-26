import React from 'react';
import { Pill } from 'lucide-react';
import { ServiceDetailLayout } from '@/components/ServiceDetailLayout';

export const metadata = {
  title: 'Pharmacy Access — Prescription Coordination',
  description: 'Organize prescriptions and locate enrolled retail pharmacies as the AHCS network expands.',
};

export default function PharmacyPage() {
  return (
    <ServiceDetailLayout
      title="Pharmacy Access"
      description="Keep your active medication list and prescriptions organized so pharmacy visits are clearer and safer."
      summary="Track allergies and prescribed medications in one place to help reduce accidental interactions during care."
      availability="Participating retail pharmacies are shown in the directory once licensed verification is complete."
      heroImage="/images/service-pharmacy.jpg"
      heroAlt="Pharmacist handing a plain prescription bag at a modern pharmacy counter"
      icon={Pill}
      highlights={[
        'Centralized active medication tracker',
        'Self-reported allergy reminder highlights',
        'Organized digital prescription attachments',
        'Verified pharmacy directory lookup',
        'Zero automatic medicine claims or insurance promises',
        'Consult licensed pharmacists for dispensing advice',
      ]}
      ctaLabel="Find Pharmacy"
      ctaHref="/find-care?category=PHARMACY"
    />
  );
}
