/**
 * Smart Civic Issue System - Department Complaint Details Controller
 */
let deptComplaintId = null;
let deptMapInstance = null;

document.addEventListener('DOMContentLoaded', () => {
  const params = new URLSearchParams(window.location.search);
  deptComplaintId = params.get('id');
  if (!deptComplaintId) {
    window.location.href = 'department-complaints.html';
    return;
  }
  loadDeptComplaintDetails();
  setupDeptActions();
});

async function loadDeptComplaintDetails() {
  const loader = document.getElementById('deptLoader');
  const content = document.getElementById('deptContent');

  const res = await DEPT_API.get(`/complaints/${deptComplaintId}`);
  if (!res || !res.ok || !res.data || !res.data.complaint) {
    if (loader) {
      loader.innerHTML = `
        <div class="empty-state">
          <i class="fa-solid fa-triangle-exclamation" style="color: #ef4444;"></i>
          <h4>Complaint Not Accessible</h4>
          <p>This complaint does not exist or is not assigned to your department.</p>
          <a href="department-complaints.html" class="btn btn-outline" style="margin-top: 16px;">Back to Queue</a>
        </div>
      `;
    }
    return;
  }

  const c = res.data.complaint;
  const history = res.data.history || [];

  loader.style.display = 'none';
  content.style.display = 'grid';

  document.getElementById('deptComplaintHeader').textContent = `Complaint #${c.complaint_id}`;
  document.getElementById('deptCardId').textContent = `Complaint #${c.complaint_id}`;
  document.getElementById('deptStatusBadge').innerHTML = getStatusBadge(c.status);
  document.getElementById('deptCategory').textContent = c.category_name;
  document.getElementById('deptSeverity').textContent = c.severity || 'medium';
  document.getElementById('deptAssignedDate').textContent = formatDate(c.assigned_at || c.created_at);
  document.getElementById('deptDescription').textContent = c.description;
  document.getElementById('deptAddress').textContent = c.address;

  const located = Number.isFinite(c.latitude) && Number.isFinite(c.longitude);
  document.getElementById('deptCoords').textContent = located
    ? `${c.latitude.toFixed(6)}, ${c.longitude.toFixed(6)}`
    : 'Location unavailable';

  document.getElementById('deptOriginalPhoto').src = c.image_path ? `/${c.image_path}` : 'assets/placeholder.svg';

  if (located) {
    initDeptMap(c.latitude, c.longitude, c);
  }

  const startBox = document.getElementById('startWorkBox');
  const progressBox = document.getElementById('progressBox');
  const resolveBox = document.getElementById('submitResolutionBox');
  const readOnlyBox = document.getElementById('deptReadOnlyNotice');

  startBox.style.display = c.status === 'Assigned' ? 'block' : 'none';
  progressBox.style.display = c.status === 'In Progress' ? 'block' : 'none';
  resolveBox.style.display = (c.status === 'Assigned' || c.status === 'In Progress') ? 'block' : 'none';
  readOnlyBox.style.display = (c.status === 'Pending Verification' || c.status === 'Resolved') ? 'block' : 'none';

  renderDeptTimeline(history);
}

function initDeptMap(lat, lng, complaint) {
  const el = document.getElementById('deptDetailMap');
  if (!el) return;
  if (!deptMapInstance) {
    deptMapInstance = L.map('deptDetailMap').setView([lat, lng], 16);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(deptMapInstance);
  } else {
    deptMapInstance.setView([lat, lng], 16);
  }
  L.marker([lat, lng]).addTo(deptMapInstance).bindPopup(`<strong>${complaint.category_name}</strong><br>${complaint.address}`).openPopup();
  setTimeout(() => deptMapInstance.invalidateSize(), 250);
}

function renderDeptTimeline(history) {
  const container = document.getElementById('deptTimeline');
  if (!container) return;
  if (!history.length) {
    container.innerHTML = `<div style="color: var(--text-muted); font-size: 13px;">No timeline events yet.</div>`;
    return;
  }
  container.innerHTML = [...history].reverse().map((item, idx) => `
    <div class="timeline-item">
      <div class="timeline-dot" style="${idx === 0 ? 'background: #16a34a;' : ''}"></div>
      <div class="timeline-header">
        <span class="timeline-status">
          ${item.old_status ? `<span style="color:#64748b;font-size:12px;">${item.old_status} &rarr;</span> ` : ''}
          <strong>${item.new_status}</strong>
        </span>
        <span class="timeline-time">${formatDate(item.updated_at)}</span>
      </div>
      <div class="timeline-remark">"${item.admin_remark || 'No remark entered.'}"</div>
      <div class="timeline-author"><i class="fa-solid fa-user-check"></i> <span>Recorded by ${item.updated_by_name || 'System'}</span></div>
    </div>
  `).join('');
}

function setupDeptActions() {
  const startBtn = document.getElementById('startWorkBtn');
  if (startBtn) {
    startBtn.addEventListener('click', async () => {
      const remark = document.getElementById('startRemarkInput').value.trim();
      startBtn.disabled = true;
      const res = await DEPT_API.post(`/complaints/${deptComplaintId}/start`, { remark });
      if (res && res.ok && res.data && res.data.success) {
        showToast('Complaint marked In Progress.', 'success');
        document.getElementById('startRemarkInput').value = '';
        await loadDeptComplaintDetails();
      } else {
        showToast((res && res.data && res.data.message) || 'Could not start work.', 'error');
      }
      startBtn.disabled = false;
    });
  }

  const progressBtn = document.getElementById('addProgressBtn');
  if (progressBtn) {
    progressBtn.addEventListener('click', async () => {
      const remark = document.getElementById('progressRemarkInput').value.trim();
      if (!remark) {
        showToast('Enter a progress remark.', 'error');
        return;
      }
      progressBtn.disabled = true;
      const res = await DEPT_API.post(`/complaints/${deptComplaintId}/progress`, { remark });
      if (res && res.ok && res.data && res.data.success) {
        showToast('Progress remark added.', 'success');
        document.getElementById('progressRemarkInput').value = '';
        await loadDeptComplaintDetails();
      } else {
        showToast((res && res.data && res.data.message) || 'Failed to add remark.', 'error');
      }
      progressBtn.disabled = false;
    });
  }

  const resForm = document.getElementById('resolutionUploadForm');
  if (resForm) {
    resForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fileInput = document.getElementById('resolutionPhotoInput');
      const remarkInput = document.getElementById('resolutionRemarkInput');
      const submitBtn = document.getElementById('submitResolutionBtn');

      if (!fileInput.files || !fileInput.files[0]) {
        showToast('Select a resolution photograph.', 'error');
        return;
      }
      const fd = new FormData();
      fd.append('image', fileInput.files[0]);
      fd.append('remark', remarkInput.value.trim());

      submitBtn.disabled = true;
      const orig = submitBtn.innerHTML;
      submitBtn.innerHTML = `<span class="loading-spinner"></span> Uploading...`;

      const res = await DEPT_API.postForm(`/complaints/${deptComplaintId}/resolve`, fd);
      if (res && res.ok && res.data && res.data.success) {
        showToast('Resolution submitted for administrator verification!', 'success');
        resForm.reset();
        await loadDeptComplaintDetails();
      } else {
        showToast((res && res.data && res.data.message) || 'Failed to submit resolution.', 'error');
      }
      submitBtn.disabled = false;
      submitBtn.innerHTML = orig;
    });
  }
}
