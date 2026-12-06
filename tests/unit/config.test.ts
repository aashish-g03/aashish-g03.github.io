import config from '../../next.config';

it('exports static with trailing slashes', () => {
  expect(config.output).toBe('export');
  expect(config.trailingSlash).toBe(true);
  expect(config.images?.unoptimized).toBe(true);
});
