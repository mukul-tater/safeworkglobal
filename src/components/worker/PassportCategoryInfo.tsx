import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';

export default function PassportCategoryInfo() {
  return <Dialog>
    <DialogTrigger asChild>
      <Button type="button" variant="ghost" size="icon" className="h-11 w-11 text-primary" aria-label="Where to find ECR or ECNR on your passport" title="Where to find ECR or ECNR on your passport">
        <Info className="h-4 w-4" />
      </Button>
    </DialogTrigger>
    <DialogContent className="max-w-lg max-h-[85dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Passport category / पासपोर्ट श्रेणी</DialogTitle>
        <DialogDescription>Check the endorsement on your passport’s last page. / पासपोर्ट के अंतिम पृष्ठ पर देखें।</DialogDescription>
      </DialogHeader>
      <figure className="space-y-2">
        <figcaption className="text-xs font-medium text-muted-foreground">Demo passport — not a real document / केवल उदाहरण</figcaption>
        <div role="img" aria-label="Demo of passport last page with ECR endorsement highlighted at the top" className="rounded-md border border-border bg-muted/30 p-4 space-y-5">
          <div className="border-2 border-primary rounded-md p-3 text-center text-primary font-semibold">EMIGRATION CHECK REQUIRED (ECR)<p className="text-xs font-normal mt-1">↑ Last page endorsement / अंतिम पृष्ठ पर अंकित</p></div>
          <div className="space-y-2 text-xs text-muted-foreground"><p>Father / Legal Guardian: —</p><p>Mother: —</p><p>Address: —</p><p>Old Passport: —</p><p>File Number: —</p></div>
        </div>
      </figure>
      <div className="space-y-3 text-sm">
        <p><strong>ECR:</strong> Look for “EMIGRATION CHECK REQUIRED” on the last page. / अंतिम पृष्ठ पर यह लिखावट हो तो ECR चुनें।</p>
        <p><strong>ECNR / Non-ECR:</strong> Modern Indian passports generally have no ECR endorsement; “ECNR” itself may not be printed. / ECR की लिखावट न होने पर सामान्यतः Non-ECR होता है; ECNR अलग से लिखा होना आवश्यक नहीं है।</p>
        <p>If the endorsement is unclear, upload clear pages and ask SafeWork to review before selecting. / स्पष्ट न हो तो साफ फोटो अपलोड करके SafeWork से पुष्टि करें।</p>
        <a className="text-primary underline" href="https://www.passportindia.gov.in/psp/onlineHtml/NonEcrDocuments" target="_blank" rel="noopener noreferrer">Passport Seva — Non-ECR guidance</a>
      </div>
    </DialogContent>
  </Dialog>;
}