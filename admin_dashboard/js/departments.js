/**
 * Smart Civic Issue System - Departments Controller
 */
document.addEventListener('DOMContentLoaded', () => {
  loadDepartments();
});

async function loadDepartments() {
  const tbody = document.getElementById('departmentsTbody');
  if (!tbody) return;

  const res = await API.get('/departments');
  if (!res || !res.ok || !res.data || !res.data.departments) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; color: #ef4444; padding: 24px;">
          Failed to load departments.
        </td>
      </tr>
    `;
    return;
  }

  const depts = res.data.departments;
  if (depts.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align: center; padding: 24px; color: var(--text-muted);">
          No departments configured.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = depts.map(d => `
    <tr>
      <td>
        <div style="font-weight: 700; color: var(--text-main);">${d.name}</div>
        <div style="font-size: 11.5px; color: var(--text-muted);">${d.description || ''}</div>
      </td>
      <td>
        <span style="font-size: 12px; color: var(--primary); font-weight: 600;">
          ${(d.mapped_categories || []).join(', ') || 'General'}
        </span>
      </td>
      <td><strong>${d.total}</strong></td>
      <td>${d.assigned}</td>
      <td>${d.in_progress}</td>
      <td><strong style="color: #b45309;">${d.pending_verification}</strong></td>
      <td><strong style="color: #15803d;">${d.resolved}</strong></td>
      <td>
        <a href="complaints.html?department_id=${d.id}" class="btn btn-outline btn-sm">
          <i class="fa-solid fa-eye"></i> View Complaints
        </a>
      </td>
    </tr>
  `).join('');
}
