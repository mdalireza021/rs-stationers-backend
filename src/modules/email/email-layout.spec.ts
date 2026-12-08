import { escapeHtml, renderEmail } from './email-layout.js';

const store = { name: 'Rs Stationers', websiteUrl: 'https://rs.example' };

describe('escapeHtml', () => {
  it('escapes markup and quotes', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;',
    );
  });
});

describe('renderEmail', () => {
  const content = renderEmail(store, 'Order RS-000007 received', {
    heading: 'Thank you <Jane>',
    paragraphs: ['First <script>alert(1)</script>', 'Second'],
    rows: [['2 × Sneaker', 'tk 2,900.00']],
    totalRows: [['Total', 'tk 2,960.00']],
    action: { label: 'Open', url: 'https://rs.example/a?b=1&c="2"' },
    closing: ['Bye'],
  });

  it('escapes everything it puts in the HTML', () => {
    expect(content.subject).toBe('Order RS-000007 received');
    expect(content.html).toContain('Thank you &lt;Jane&gt;');
    expect(content.html).toContain(
      'First &lt;script&gt;alert(1)&lt;/script&gt;',
    );
    expect(content.html).not.toContain('<script>');
    expect(content.html).toContain(
      'href="https://rs.example/a?b=1&amp;c=&quot;2&quot;"',
    );
    expect(content.html).toContain('Rs Stationers · https://rs.example');
  });

  it('writes the same in plain text', () => {
    expect(content.text).toBe(
      [
        'Thank you <Jane>',
        '',
        'First <script>alert(1)</script>',
        '',
        'Second',
        '',
        '2 × Sneaker: tk 2,900.00',
        'Total: tk 2,960.00',
        '',
        'Open: https://rs.example/a?b=1&c="2"',
        '',
        'Bye',
        '',
        'Rs Stationers · https://rs.example',
      ].join('\n'),
    );
  });

  it('leaves out the table and the button when there are none', () => {
    const plain = renderEmail(
      { name: 'Rs Stationers', websiteUrl: null },
      'Hi',
      { heading: 'Hi', paragraphs: ['Hello'] },
    );
    expect(plain.html).not.toContain('<table');
    expect(plain.html).not.toContain('<a ');
    expect(plain.text).toBe('Hi\n\nHello\n\nRs Stationers');
  });
});
