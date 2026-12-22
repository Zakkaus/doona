import {honkProbes} from '../dae/probes';
import * as probes from './probeOptions';

// The probe choices and requests as honk has them, unless a test gives the engine.
type Choices = Parameters<typeof probes.probeChoices>;
type Options = Parameters<typeof probes.optionsProbe>;
export const probeChoices = (capabilities: Choices[0], type: Choices[1], group?: Choices[2], protocols?: Choices[3], engine: Choices[4] = honkProbes) =>
  probes.probeChoices(capabilities, type, group, protocols, engine);
export const optionsProbe = (
  capabilities: Options[0],
  target: Options[1],
  options: Options[2] = probes.probeDefaults,
  group?: Options[3],
  protocols?: Options[4]
) => probes.optionsProbe(capabilities, target, options, group, protocols, honkProbes);
