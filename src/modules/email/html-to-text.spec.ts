import { decodeEntities, htmlToText } from './html-to-text.js';

describe('htmlToText', () => {
  it('separates blocks with a blank line and collapses spaces', () => {
    expect(
      htmlToText(
        '<h1>Hello\n  there</h1>\n<p>One <strong>bold</strong> word.</p><div>Two<br>lines</div>',
      ),
    ).toBe('Hello there\n\nOne bold word.\n\nTwo\nlines');
  });

  it('writes a table row per line, two cells as label: value', () => {
    expect(
      htmlToText(
        '<table><tr><td>Pen</td><td>tk 10.00</td></tr><tr><th>A</th><th>B</th><th>C</th></tr></table><p>After</p>',
      ),
    ).toBe('Pen: tk 10.00\nA | B | C\n\nAfter');
  });

  it('writes list items with a dash', () => {
    expect(htmlToText('<ul><li>One</li><li>Two</li></ul>')).toBe(
      '- One\n- Two',
    );
  });

  it('shows where links go: label: url alone on a line, label (url) in a sentence', () => {
    expect(
      htmlToText(
        '<p><a href="https://rs.example/reset?a=1&amp;b=2">Reset password</a></p>' +
          '<p>Read <a href="https://rs.example/terms"> our terms </a>first.</p>' +
          '<p><a href="https://rs.example">https://rs.example</a></p>' +
          '<p>Mail <a href="mailto:shop@rs.example">shop@rs.example</a></p>',
      ),
    ).toBe(
      [
        'Reset password: https://rs.example/reset?a=1&b=2',
        'Read our terms (https://rs.example/terms) first.',
        'https://rs.example',
        'Mail shop@rs.example',
      ].join('\n\n'),
    );
  });

  it('leaves out the head, scripts, styles and comments, and shows pictures by their alt', () => {
    expect(
      htmlToText(
        '<html><head><title>Subject</title><style>p{}</style></head><body><!-- note --><p>Hi <img src="https://x/a.png" alt="logo"></p><script>alert(1)</script></body></html>',
      ),
    ).toBe('Hi logo');
  });

  it('decodes character references', () => {
    expect(
      htmlToText('<p>&lt;b&gt; &amp; &quot;x&quot; &#39;y&#39; &#x2014;</p>'),
    ).toBe(`<b> & "x" 'y' —`);
    expect(decodeEntities('&unknown; &#0; &#xFFFFFFFF;')).toBe(
      '&unknown; &#0; &#xFFFFFFFF;',
    );
  });

  it('is empty for no text', () => {
    expect(htmlToText('')).toBe('');
    expect(htmlToText('<p> </p>')).toBe('');
  });
});
