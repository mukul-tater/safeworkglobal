# Add UAE marble recruitment jobs

## Placement and charges
- Place the opportunity in Find Jobs → UAE → Mason (tiles/marble), with Masonry as the broader category.
- Use two clearly named listings: Marble Mason and Marble Finisher.
- Set the service charge to ₹35,400 per worker for both listings. Display the existing +GST wording without changing payment calculations.

## Listing content
Use only the supplied poster and confirmed charge:
- Location: Dubai / Sharjah, UAE.
- Vacancies: 30 Marble Masons and 30 Marble Finishers.
- Advertised salary range: AED 1,600–2,000. Do not invent the pay period.
- Working hours: 8 hours per day; Sunday weekly rest; overtime applicable after 8 working hours.
- Employment visa; company-provided accommodation, transportation, medical and insurance.
- Annual leave, overtime and other applicable benefits according to UAE labour laws.

Do not infer which poster logo is the legal employer, invent eligibility requirements, or replace existing listings unrelated to this recruitment.

## Implementation and verification
1. Check the live catalog for matching marble recruitment listings and inspect the existing job creation fields before making changes. Update only confirmed matches, or add separate listings without duplicates.
2. Use the existing job-management process and keep current application, worker journey and payment rules unchanged. Do not change the schema unless a required field cannot be represented.
3. Ensure Marble Finisher appears under the same UAE marble trade as Marble Mason.
4. Check both listings in Find Jobs and job details, including vacancy counts, native-currency salary, service charge and Back to Jobs navigation.
5. Verify existing UAE listings remain unchanged and run relevant category tests and app checks.

## Technical details
Use the existing UAE trade resolver and job browse category helper. Add a focused resolver test if Marble Finisher needs an explicit matching rule. Preserve server-side service-charge pricing and stored payment totals.
