import type {ClipboardEvent} from 'react';

const defaultPorts: Record<string, string> = {'http:': '80', 'https:': '443', 'ws:': '80', 'wss:': '443'};

// The host and port a URL names, the port empty when neither the URL nor its scheme gives one; null for other text.
export function urlTarget(text: string): {host: string; port: string} | null {
  const value = text.trim();
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value) || !URL.canParse(value)) return null;
  const {protocol, hostname, port} = new URL(value);
  return hostname ? {host: hostname.replace(/^\[(.*)\]$/, '$1'), port: port || (defaultPorts[protocol] ?? '')} : null;
}

// For a field that takes a host name: a pasted URL fills in its host instead; any other text pastes as it is.
export const pasteTarget = (fill: (target: {host: string; port: string}) => void) => (event: ClipboardEvent) => {
  const target = urlTarget(event.clipboardData.getData('text/plain'));
  if (!target) return;
  event.preventDefault();
  fill(target);
};
