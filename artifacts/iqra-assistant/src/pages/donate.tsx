import { useMemo, useState } from "react";
import { AppLayout } from "@/components/layout";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Heart, Loader2 } from "lucide-react";
import { useCreateDonationCheckout } from "@workspace/api-client-react";
import { useToast } from "@/hooks/use-toast";
import { getLocalPayments, getDisplayDonation } from "@/lib/local-payments";

const PRESET_AMOUNTS = [10, 25, 50, 100];

export default function Donate() {
  const [amount, setAmount] = useState<number>(25);
  const [customAmount, setCustomAmount] = useState<string>("");
  const [anonymous, setAnonymous] = useState(false);
  const { toast } = useToast();

  const local = useMemo(() => getLocalPayments(), []);

  const usdAmount = (customAmount ? parseFloat(customAmount) : amount) || 0;
  const display = useMemo(
    () => getDisplayDonation(usdAmount > 0 ? usdAmount : 0, local.countryCode),
    [usdAmount, local.countryCode],
  );

  const checkoutMutation = useCreateDonationCheckout({
    mutation: {
      onSuccess: (data) => {
        if (data.url) {
          window.location.href = data.url;
        } else {
          toast({ title: "Checkout Error", description: "No checkout URL returned.", variant: "destructive" });
        }
      },
      onError: (error: any) => {
        toast({ title: "Checkout Error", description: error?.error || "Failed to create checkout session.", variant: "destructive" });
      }
    }
  });

  const handleDonate = () => {
    const finalAmount = customAmount ? parseFloat(customAmount) : amount;
    if (isNaN(finalAmount) || finalAmount <= 0) {
      toast({ title: "Invalid Amount", description: "Please enter a valid donation amount.", variant: "destructive" });
      return;
    }

    checkoutMutation.mutate({
      data: { amount: finalAmount, anonymous, ...(local.countryCode ? { country: local.countryCode } : {}) },
    });
  };

  return (
    <AppLayout>
      <div className="flex-1 overflow-y-auto p-4 md:p-8 lg:p-12 flex justify-center items-center">
        <div className="max-w-xl w-full">
          <div className="text-center mb-10">
            <div className="inline-flex items-center justify-center p-4 bg-primary/10 text-primary rounded-full mb-6">
              <Heart className="w-8 h-8 fill-primary" />
            </div>
            <h1 className="text-4xl font-serif font-bold text-foreground mb-4">Support IQRA</h1>
            <p className="text-lg text-muted-foreground max-w-md mx-auto">
              Everyone can ask IQRA some questions free. Each answer costs us money, so question packs cover the rest for now. Your donation helps pay for the free questions. With enough donors and sponsors, we hope to make IQRA free for everyone.
            </p>
          </div>

          <Card className="border-border/50 shadow-xl shadow-primary/5">
            <CardHeader>
              <CardTitle className="font-serif">Make a one-time donation</CardTitle>
              <CardDescription>Select an amount or enter a custom contribution.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                {PRESET_AMOUNTS.map((preset) => (
                  <Button
                    key={preset}
                    variant={amount === preset && !customAmount ? "default" : "outline"}
                    className={`h-16 text-lg ${amount === preset && !customAmount ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : ''}`}
                    onClick={() => {
                      setAmount(preset);
                      setCustomAmount("");
                    }}
                  >
                    ${preset}
                  </Button>
                ))}
              </div>

              <div className="space-y-3">
                <Label htmlFor="custom-amount">Custom Amount</Label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground text-lg">$</span>
                  <Input
                    id="custom-amount"
                    type="number"
                    min="1"
                    step="1"
                    placeholder="Other amount"
                    className="pl-10 h-14 text-lg bg-background"
                    value={customAmount}
                    onChange={(e) => {
                      setCustomAmount(e.target.value);
                      setAmount(0);
                    }}
                  />
                </div>
              </div>

              {display.isLocal && usdAmount > 0 && (
                <p className="text-sm text-muted-foreground">
                  You'll be charged approximately{" "}
                  <span className="font-medium text-foreground">{display.formatted}</span>{" "}
                  in your local currency.
                </p>
              )}

              <div className="rounded-lg border border-border/50 bg-muted/30 p-4 space-y-3">
                <p className="text-sm font-medium text-foreground">
                  {local.countryName
                    ? `Payment methods available in ${local.flag} ${local.countryName}`
                    : "Available payment methods"}
                </p>
                <div className="flex flex-wrap gap-2" data-testid="list-payment-methods">
                  {local.methods.map((method) => (
                    <Badge key={method} variant="secondary" className="font-normal">
                      {method}
                    </Badge>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  The exact options shown at checkout depend on your device and browser.
                </p>
              </div>

              <label className="flex items-center gap-3 pt-2 cursor-pointer">
                <Checkbox
                  checked={anonymous}
                  onCheckedChange={(v) => setAnonymous(v === true)}
                  data-testid="checkbox-anonymous"
                />
                <span className="text-sm text-muted-foreground">
                  List me as anonymous on the sponsors page
                </span>
              </label>
            </CardContent>
            <CardFooter className="bg-muted/30 pt-6">
              <Button 
                size="lg" 
                className="w-full text-lg h-14 font-medium" 
                onClick={handleDonate}
                disabled={checkoutMutation.isPending}
              >
                {checkoutMutation.isPending ? (
                  <><Loader2 className="w-5 h-5 mr-2 animate-spin" /> Processing...</>
                ) : (
                  <>Donate ${usdAmount}</>
                )}
              </Button>
            </CardFooter>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
