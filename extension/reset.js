async function loadAccounts() {
  const result = await chrome.storage.local.get(['accounts']);
  return Array.isArray(result.accounts) ? result.accounts : [];
}

async function saveAccounts(accounts) {
  await chrome.storage.local.set({ accounts });
}

async function render() {
  const accounts = await loadAccounts();
  const tbody = document.getElementById('tbody');
  const table = document.getElementById('accountsTable');
  const empty = document.getElementById('empty');

  tbody.innerHTML = '';

  if (accounts.length === 0) {
    table.style.display = 'none';
    empty.style.display = 'block';
    return;
  }

  table.style.display = 'table';
  empty.style.display = 'none';

  for (let i = 0; i < accounts.length; i++) {
    const account = accounts[i];
    const tr = document.createElement('tr');

    const tdUser = document.createElement('td');
    tdUser.textContent = account.username;
    tr.appendChild(tdUser);

    const tdClaimed = document.createElement('td');
    tdClaimed.textContent = account.claimedAt ? new Date(account.claimedAt).toLocaleString() : '—';
    tr.appendChild(tdClaimed);

    const tdBtn = document.createElement('td');
    const btn = document.createElement('button');
    btn.className = 'btn-clear';
    btn.textContent = 'Clear';
    btn.disabled = !account.claimedAt;
    btn.addEventListener('click', async () => {
      delete account.claimedAt;
      await saveAccounts(accounts);
      showStatus(`Cleared claimed status for ${account.username}`);
      render();
    });
    tdBtn.appendChild(btn);
    tr.appendChild(tdBtn);

    tbody.appendChild(tr);
  }
}

function showStatus(msg) {
  const el = document.getElementById('status');
  el.textContent = msg;
  setTimeout(() => { el.textContent = ''; }, 3000);
}

document.getElementById('clearAll').addEventListener('click', async () => {
  const accounts = await loadAccounts();
  let cleared = 0;
  for (const account of accounts) {
    if (account.claimedAt) {
      delete account.claimedAt;
      cleared++;
    }
  }
  if (cleared > 0) {
    await saveAccounts(accounts);
    showStatus(`Cleared claimed status for ${cleared} account(s).`);
  } else {
    showStatus('No accounts had a claimed status to clear.');
  }
  render();
});

render();