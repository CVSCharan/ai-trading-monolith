// ============================================
// AppearanceSettings — local browser motion & density preferences
// ============================================

import { MonitorPlay, Sparkles } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Switch } from '../../components/ui/switch';
import { toast } from '../../components/ui/use-toast';
import { useThreeEffects } from '../../context/EffectsPreferenceContext';

export function AppearanceSettings() {
  const { threeEnabled, setThreeEnabled, compactDensity, setCompactDensity } = useThreeEffects();

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-sky-400" />
            Motion &amp; 3D Effects
          </CardTitle>
          <CardDescription>
            Decorative Three.js backdrop and animated transitions. Disabling skips loading the 3D
            bundle entirely, cutting first-paint cost on sign-in and boot screens.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-xs">
          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-medium text-slate-200">
                <MonitorPlay className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                3D quant backdrop (Three.js)
              </div>
              <p className="mt-1 text-slate-400">
                Live candlestick tape with 9/21 EMA curves on the login and boot screens. Applies
                across this browser; the OS reduced-motion setting is respected by default.
              </p>
            </div>
            <Switch
              aria-label="Enable 3D quant backdrop"
              checked={threeEnabled}
              onCheckedChange={(checked) => {
                setThreeEnabled(checked);
                toast({
                  title: checked ? '3D effects enabled' : '3D effects disabled',
                  description: checked
                    ? 'The Three.js backdrop will load on the next screen that uses it.'
                    : 'The Three.js bundle is no longer requested on this browser.',
                  variant: 'success',
                });
              }}
            />
          </div>
          <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 font-medium text-slate-200">
                <MonitorPlay className="h-3.5 w-3.5 shrink-0 text-sky-400" />
                Compact density
              </div>
              <p className="mt-1 text-slate-400">
                Tighter table rows and card padding on high-density desks such as the trading
                blotter. Better for laptops and large order books.
              </p>
            </div>
            <Switch
              aria-label="Enable compact density"
              checked={compactDensity}
              onCheckedChange={(checked) => {
                setCompactDensity(checked);
                toast({
                  title: checked ? 'Compact density on' : 'Compact density off',
                  description: 'Applies to the trading desk immediately.',
                  variant: 'success',
                });
              }}
            />
          </div>
          <p className="text-slate-500">
            Preference is stored locally in this browser and synced across tabs. No account data
            is involved.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
