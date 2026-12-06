/** GA only runs on the real site, so local runs, CI and Lighthouse never send hits. */
export function isProductionHost(host: string): boolean {
  return host === 'aashishgupta.tech' || host === 'www.aashishgupta.tech' || host === 'aashish-g03.github.io';
}
