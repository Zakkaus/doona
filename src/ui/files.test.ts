import {expect, it} from 'vitest';
import {csvLine} from './files';

it('quotes record delimiters and escapes quotes without changing field contents', () => {
  expect(csvLine(['a\rb', 'c\nd', 'e\r\nf', 'g,"h', 1, null, undefined])).toBe('"a\rb","c\nd","e\r\nf","g,""h",1,,');
});

it('marks text that starts like a formula as text and leaves numbers alone', () => {
  expect(csvLine(['=1+1', '+a', '-a.example', '@name', '\tname', '=a,b'])).toBe("'=1+1,'+a,'-a.example,'@name,'\tname,\"'=a,b\"");
  expect(csvLine([-5, '-5', '+1.5', 'a=b', '—'])).toBe('-5,-5,+1.5,a=b,—');
});
