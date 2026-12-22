import {useEffect, useSyncExternalStore} from 'react';
import {offered} from '../api/capabilities';
import {subscriptionReasons} from '../api/selectors';
import {useCapabilities, useProviders} from '../store';
import {useClock} from '../ui/clock';
import {readSeen, saveSeen, subscribeSeen} from './seenReasons';

// Whether a subscription is running out for a reason not seen yet; having the Nodes page open counts as seeing the
// present ones.
export function useSubscriptionDue(onNodes: boolean): boolean {
  const resources = useCapabilities().data?.resources;
  const providers = useProviders(offered(resources, 'providers', {whileLoading: false})).data?.providers;
  // As one string, so the clock re-renders the shell only when a reason changes.
  const reasons = useClock(now => subscriptionReasons(providers ?? [], now).join('\n'));
  const seen = useSyncExternalStore(subscribeSeen, readSeen);
  const loaded = !!providers;
  useEffect(() => {
    if (onNodes && loaded) saveSeen(reasons ? reasons.split('\n') : []);
  }, [onNodes, loaded, reasons]);
  if (onNodes || !reasons) return false;
  return reasons.split('\n').some(reason => !seen.includes(reason));
}
