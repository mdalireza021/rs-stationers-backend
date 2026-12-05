import { sanitizeContentHtml } from './html-sanitizer.js';

describe('sanitizeContentHtml', () => {
  it('keeps formatting, headings, lists, tables, links and pictures', () => {
    const html =
      '<h1>About us</h1><p>We sell <strong>pens</strong> &amp; <em>paper</em>.</p>' +
      '<ul><li>One</li></ul><table><tbody><tr><td colspan="2">Cell</td></tr></tbody></table>' +
      '<a href="https://example.com" title="Site">Site</a>' +
      '<img src="https://cdn.example.com/a.png" alt="A" width="10" />';
    expect(sanitizeContentHtml(html)).toBe(html);
  });

  it('drops scripts, styles, event handlers, frames and forms', () => {
    expect(
      sanitizeContentHtml(
        '<p onclick="steal()" style="color:red">Hi</p><script>alert(1)</script>' +
          '<style>p{}</style><iframe src="https://evil.test"></iframe>' +
          '<form action="https://evil.test"><input name="card" /></form>',
      ),
    ).toBe('<p>Hi</p>');
  });

  it('drops links and pictures with other schemes', () => {
    expect(
      sanitizeContentHtml(
        '<a href="javascript:alert(1)">x</a><a href="//evil.test">y</a>' +
          '<img src="http://cdn.example.com/a.png" /><img src="data:image/png;base64,AA" />' +
          '<a href="mailto:shop@example.com">mail</a>',
      ),
    ).toBe(
      '<a>x</a><a>y</a><img /><img /><a href="mailto:shop@example.com">mail</a>',
    );
  });

  it('makes links that open a new tab safe', () => {
    expect(
      sanitizeContentHtml(
        '<a href="https://example.com" target="_blank">x</a>',
      ),
    ).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>',
    );
  });
});
