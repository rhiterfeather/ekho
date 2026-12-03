import type { Router } from '@angular/router';

/** Back to the page Settings was opened from (the gear is reachable from anywhere). */
export function leaveSettings(router: Router): void {
  const from = router.lastSuccessfulNavigation()?.previousNavigation?.finalUrl;
  void router.navigateByUrl(from && !from.toString().startsWith('/settings') ? from : '/library');
}
