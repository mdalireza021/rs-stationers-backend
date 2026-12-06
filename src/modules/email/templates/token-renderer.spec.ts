import {
  composeEmail,
  renderBody,
  renderSubject,
  tokensIn,
} from './token-renderer.js';

const store = { name: 'Rs Stationers', websiteUrl: null };
const table = '<table><tr><td>Pen</td><td>tk 10.00</td></tr></table>';
const tokens = {
  'Order.OrderNumber': 'RS-000007',
  'Order.CustomerFirstName': '<b>Jo</b> & "Co"',
  'Order.Products': { html: table },
};

describe('tokensIn', () => {
  it('finds each token once, in order', () => {
    expect(
      tokensIn('%Order.OrderNumber% 50% off %Store.Name% %Order.OrderNumber%'),
    ).toEqual(['Order.OrderNumber', 'Store.Name']);
  });

  it('does not take a lone or dotless percent for a token', () => {
    expect(tokensIn('50% off, 20%OFF%, %%, %Store.%')).toEqual([]);
  });
});

describe('renderSubject', () => {
  it('fills in plain text on one line, leaving unknown tokens', () => {
    expect(
      renderSubject(
        'Order %Order.OrderNumber% for %Order.CustomerFirstName% %Order.Unknown%',
        { ...tokens, 'Order.OrderNumber': 'RS-000007\r\nBcc: x' },
      ),
    ).toBe('Order RS-000007 Bcc: x for <b>Jo</b> & "Co" %Order.Unknown%');
  });
});

describe('renderBody', () => {
  it('escapes text values and puts HTML values in as they are', () => {
    expect(
      renderBody(
        '<p>Hi %Order.CustomerFirstName%</p>%Order.Products%%Order.Unknown%',
        tokens,
      ),
    ).toBe(
      `<p>Hi &lt;b&gt;Jo&lt;/b&gt; &amp; &quot;Co&quot;</p>${table}%Order.Unknown%`,
    );
  });

  it('puts values in a tag as escaped text, an HTML value too', () => {
    expect(
      renderBody(
        '<a href="%Order.CustomerFirstName%" title="%Order.Products%">x</a>',
        tokens,
      ),
    ).toBe(
      '<a href="&lt;b&gt;Jo&lt;/b&gt; &amp; &quot;Co&quot;" title="Pen: tk 10.00">x</a>',
    );
  });
});

describe('composeEmail', () => {
  it('fills in the template and puts it in the layout, with a text part', () => {
    const email = composeEmail(
      {
        subject: 'Order %Order.OrderNumber%',
        body: '<p>Thanks</p>\n%Order.Products%',
      },
      tokens,
      store,
    );
    expect(email?.subject).toBe('Order RS-000007');
    expect(email?.html).toContain('<title>Order RS-000007</title>');
    expect(email?.html).toContain('<td>Pen</td>');
    expect(email?.text).toBe('Thanks\n\nPen: tk 10.00\n\nRs Stationers');
  });

  it('sanitizes what the values make, so a value cannot add a script link', () => {
    const email = composeEmail(
      { subject: 'Hi', body: '<a href="%Link.Url%">Open</a>' },
      { 'Link.Url': 'javascript:alert(1)' },
      store,
    );
    expect(email?.html).toContain('<a>Open</a>');
    expect(email?.html).not.toContain('javascript');
  });

  it('is null when the subject or the body comes out empty', () => {
    const empty = { 'Order.Note': '' };
    expect(
      composeEmail({ subject: '%Order.Note%', body: '<p>x</p>' }, empty, store),
    ).toBeNull();
    expect(
      composeEmail({ subject: 'x', body: '<script>x</script>' }, empty, store),
    ).toBeNull();
  });
});
