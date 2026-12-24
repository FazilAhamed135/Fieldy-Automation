const { stripVTControlCharacters } = require('node:util');

function describeFailure(item) {
  const message = stripVTControlCharacters(item.errors.join('\n'));
  const balances = [...message.matchAll(/(?:Error: )?(QA (East|West) \w+) (opening_balance|credit|debit)\s+expect[^]*?Expected pattern: \/\^(\d+)[^\n]*\nReceived string:\s*"([^"]*)"/g)];
  if (balances.length && item.title.includes('Company list balances')) {
    const rows = balances.map(([, company, phase, field, expected, actual]) => [
      phase === 'East' ? 'After creation' : 'After edit',
      { opening_balance: 'Opening balance', credit: 'Credit', debit: 'Debit' }[field],
      expected, actual || '(blank)',
    ]);
    const fields = [...new Set(rows.map(r => r[1].toLowerCase()))].join(', ');
    const blank = rows.every(r => ['-', '(blank)'].includes(r[3]));
    return {
      type: 'Company • List display issue',
      title: blank ? 'Companies list shows dashes for saved financial values' : 'Company list values differ from the saved amounts',
      summary: 'The affected fields are ' + fields + '. The saved amounts are visible on Company Detail. Users cannot verify these amounts from the list.',
      steps: [
        'Open Companies and create a company using the initial amounts in the table.',
        'Save, find the company in the list and compare the financial columns with Company Detail.',
        'Edit the amounts, save and compare the same columns again.',
      ],
      records: [...new Set(balances.map(m => m[1]))].join(' → '),
      expected: 'The list should show the same amounts as Company Detail after each save.',
      actual: blank ? 'Each affected cell displays “-” instead of the saved amount.' : 'The list shows the values in the Actual column below.',
      rows,
    };
  }

  if (/Enter asset name/i.test(message) && /dd-mm-yyyy/i.test(message) && /timeout/i.test(message)) {
    const limit = message.match(/Timeout (\d+)ms exceeded while waiting on the predicate/i);
    return {
      type: 'Contact • Automation timeout',
      title: 'The Add asset test stopped at Installation Date',
      summary: 'The test could not read the first date control in the asset dialog. The run does not establish whether the control was missing, slow to load or different from the selector.',
      steps: [
        'Open Contact and start adding a contact. Fill in the contact details and add a location.',
        'Select Add asset, fill in the equipment details and choose the asset type and criticality.',
        'Open Installation Date and select a valid date. Check whether the date appears in the field.',
      ],
      expected: 'The selected date should appear and the user should be able to enter Warranty Expiry Date.',
      actual: 'The test timed out' + (limit ? ' after ' + Number(limit[1])/1000 + ' seconds' : '') +
        ' before confirming the installation date. The asset was not saved in this step.',
    };
  }

  const title = item.title.split(/ › | >> /).at(-1);
  const expected = message.match(/^Expected(?: substring| string| value| pattern)?:\s*(.+)$/m)?.[1];
  const actual = message.match(/^Received(?: string| value)?:\s*(.+)$/m)?.[1];
  const timeout = message.match(/timeout (?:of )?(\d+)ms/i);
  const action = message.match(/waiting for (?:.*?)(?:name: |getByPlaceholder\(|getByText\()['"]([^'"]+)/i)?.[1];
  const reason = message.split('\n')[0].replace(/^(?:Timeout)?Error:\s*/, '');
  const context = item.step?.split(' › ').filter(s => !/^expect\b/i.test(s)) || [];
  return {
    type: timeout ? 'Timeout • Needs investigation' : 'Failed check • Needs investigation',
    title: title + (timeout ? ' timed out' : ' failed'),
    summary: action ? 'The test stopped while waiting for “' + action + '”.' : reason || 'The test did not complete.',
    steps: ['Repeat the workflow shown below.', ...context],
    expected: expected || (action ? 'The control should be available for the next action.' : 'The reported step should complete successfully.'),
    actual: actual || (timeout ? 'The step exceeded the ' + Number(timeout[1])/1000 + '-second limit.' : reason),
  };
}
module.exports = { describeFailure };
