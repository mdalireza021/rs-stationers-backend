import { sanitizeContentHtml, sanitizeEmailHtml } from './html-sanitizer.js';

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

describe('sanitizeEmailHtml', () => {
  it('keeps inline styles, tables and token links', () => {
    const html =
      '<h1 style="font-size:20px;margin:0 0 16px">Hi</h1>' +
      '<table role="presentation" style="width:100%"><tr><td style="padding:6px 8px;color:rgb(1,2,3)">x</td></tr></table>' +
      '<a href="%Customer.PasswordRecoveryURL%" style="background:#1565c0">Go</a>';
    expect(sanitizeEmailHtml(html)).toBe(html);
  });

  it('drops styles that load or run something, scripts and handlers', () => {
    expect(
      sanitizeEmailHtml(
        '<p style="background:url(https://track.test/a.gif);color:red;behavior:x" onclick="x()">Hi</p>' +
          '<style>p{}</style><script>x()</script><a href="javascript:x()">y</a>',
      ),
    ).toBe('<p style="color:red">Hi</p><a>y</a>');
  });
});
