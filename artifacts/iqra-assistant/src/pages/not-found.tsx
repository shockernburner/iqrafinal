import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { PublicPage } from "@/components/public-page";

export default function NotFound() {
  return (
    <PublicPage>
      <div className="flex justify-center px-4 py-16">
      <Card className="w-full max-w-md">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className="h-8 w-8 text-red-500" />
            <h1 className="text-2xl font-bold text-gray-900">Page not found</h1>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            We couldn't find the page you were looking for. Tap the IQRA logo to go back home.
          </p>
        </CardContent>
      </Card>
      </div>
    </PublicPage>
  );
}
