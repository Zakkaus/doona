import {DaeCode} from './DaeCode';

// Text to copy into a terminal or a file, on its own surface: configuration lines are coloured, a command is not.
export function Snippet({text, config}: {text: string; config?: boolean}) {
  return config ? <DaeCode as="pre" className="rp-snippet" text={text} /> : <code className="rp-code rp-snippet">{text}</code>;
}
