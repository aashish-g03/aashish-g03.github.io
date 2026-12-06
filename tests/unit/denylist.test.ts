import { scanForbidden } from '../../scripts/denylist.mjs';

it('flags open-to-work wording', () => expect(scanForbidden('I am Open To Work')).toEqual(['open to work']));
it('flags the About placeholder', () => expect(scanForbidden('<p>[Now / exploring]</p>')).toEqual(['[now']));
it('allows plain Iceberg for the ETL project', () => expect(scanForbidden('Apache Iceberg tables')).toEqual([]));
it('flags Flutter', () => expect(scanForbidden('built with Flutter')).toEqual(['flutter']));
it('ignores script contents', () => expect(scanForbidden('<script>var flutter=1</script><p>ok</p>')).toEqual([]));

it('matches whole words only', () => {
  expect(scanForbidden('<p>renamed files</p>')).toEqual([]);
  expect(scanForbidden('<p>we rename it</p>')).toContain('rename');
  expect(scanForbidden('<p>the acpi table</p>')).toEqual([]); // 'acp' must not hit inside a word
  expect(scanForbidden('<template><p>Kimi</p></template>')).toContain('kimi');
  expect(scanForbidden('<p>SCD Type 2 merge in Spark SQL</p>')).toContain('SCD Type 2 merge');
  expect(scanForbidden('<p>moved new/ → cur/ once</p>')).toContain('new/ → cur/'); // terms that start or end with a non-word char
  expect(scanForbidden('<p>85% accuracy on it</p>')).toContain('85% accuracy');
  expect(scanForbidden('<p>see digisigns.in</p>')).toContain('digisigns.in');
  expect(scanForbidden('<p>see digisigns.com</p>')).toEqual([]);
});
it('decodes entities and keeps word spacing', () => {
  expect(scanForbidden('<p>the mail&nbsp;app</p>')).toContain('mail app');
  expect(scanForbidden('<p><span data-w>mail</span> <span data-w>app</span></p>')).toContain('mail app');
  expect(scanForbidden('<p>Kimi&#x27;s</p>')).toContain('kimi');
});
