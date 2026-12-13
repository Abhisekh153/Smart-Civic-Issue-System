/**
 * Smart Civic Issue System - Department Complaints Controller
 */
document.addEventListener('DOMContentLoaded', () => {
  loadDeptComplaints();
  setupDeptFilters();
});

async function loadDeptComplaints() {
  const tbody = document.getElementById('deptComplaintsTbody');
  const badge = document.getElementById('deptResultsBadge');
  if (!tbody) return;

  const search = document.getElementById('deptSearchInput').value.trim();
  const status = document.getElementById('deptStatusFilter').value;
  const sort = document.getElementById('deptSortFilter').value;

  const params = new URLSearchParams({ search, status, sort });
  const res = await DEPT_API.get(`/complaints?${params.toString()}`);

  if (!res || !res.ok || !res.data || !res.data.complaints) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:#ef4444;padding:24px;">Error loading department complaints.</td></tr>`;
    return;
  }

  const list = res.data.complaints;
  if (badge) badge.textContent = `${list.length} records`;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:28px;color:var(--text-muted);">No matching complaints found for your department.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(c => `
    <tr>
      <td><strong>#${c.complaint_id}</strong></td>
      <td>${c.category_name}</td>
      <td style="text-transform: capitalize; font-weight: 600;">${c.severity || 'medium'}</td>
      <td title="${c.description}">${c.description.length > 40 ? c.description.substring(0, 40) + '...' : c.description}</td>
      <td>${c.address}</td>
      <td style="font-size: 12px;">${formatDate(c.assigned_at || c.created_at)}</td>
      <td>${getStatusBadge(c.status)}</td>
      <td>
        <a href="department-complaint-details.html?id=${c.complaint_id}" class="btn btn-outline btn-sm">
          <i class="fa-solid fa-eye"></i> View Details
        </a>
      </td>
    </tr>
  `).join('');
}

function setupDeptFilters() {
  const searchInput = document.getElementById('deptSearchInput');
  const statusFilter = document.getElementById('deptStatusFilter');
  const sortFilter = document.getElementById('deptSortFilter');

  let timer;
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(loadDeptComplaints, 300);
    });
  }
  if (statusFilter) statusFilter.addEventListener('change', loadDeptComplaints);
  if (sortFilter) sortFilter.addEventListener('change', loadDeptComplaints);
}
