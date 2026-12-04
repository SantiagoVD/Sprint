const API_ROOT = import.meta.env?.VITE_API_BASE_URL?.replace(/\/+$/, "") || "/api";
const app = document.querySelector("#app-content");
const modalRoot = document.querySelector("#modal-root");
const toastRoot = document.querySelector("#toast-root");

const state = {
  page: "home",
  loading: true,
  apiOnline: false,
  loadErrors: [],
  owners: [],
  pets: [],
  visits: [],
  vets: [],
  petTypes: [],
  specialties: [],
  query: "",
  selectedOwnerId: null,
  selectedOwner: null,
};

const pageNames = {
  home: "Resumen",
  owners: "Propietarios",
  visits: "Visitas",
  vets: "Veterinarios",
  catalogs: "Catálogos",
};

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function messageFrom(body, status) {
  if (body && typeof body === "object") {
    return body.detail || body.message || body.title || body.error || `La API respondió HTTP ${status}.`;
  }
  return body ? String(body).slice(0, 220) : `La API respondió HTTP ${status}.`;
}

async function apiRequest(path, { method = "GET", body } = {}) {
  const options = { method, headers: { Accept: "application/json" } };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(`${API_ROOT}${path}`, options);
  } catch (error) {
    const unavailable = new Error("No se pudo conectar con PetClinic. Comprueba que la API esté iniciada en el puerto 9966.");
    unavailable.cause = error;
    throw unavailable;
  }
  const text = await response.text();
  let data = null;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }
  if (!response.ok) {
    const error = new Error(messageFrom(data, response.status));
    error.status = response.status;
    throw error;
  }
  return { data, status: response.status };
}

function listFrom(value) {
  if (Array.isArray(value)) return value;
  if (value && Array.isArray(value.content)) return value.content;
  return [];
}

function setApiStatus(online) {
  state.apiOnline = online;
  const label = online ? "API conectada" : "API sin conexión";
  const shortLabel = online ? "API activa" : "API sin conexión";
  const connection = document.querySelector("#connection-pill");
  const dots = [document.querySelector("#sidebar-status-dot"), connection?.querySelector(".status-dot")];
  dots.forEach((dot) => {
    if (!dot) return;
    dot.classList.toggle("online", online);
    dot.classList.toggle("offline", !online);
  });
  document.querySelector("#connection-label").textContent = label;
  document.querySelector("#sidebar-api-label").textContent = shortLabel;
}

async function refreshData({ quiet = false } = {}) {
  if (!state.owners.length && !state.pets.length && !state.vets.length) {
    state.loading = true;
    render();
  }
  const resources = [
    ["owners", "/owners"],
    ["pets", "/pets"],
    ["visits", "/visits"],
    ["vets", "/vets"],
    ["petTypes", "/pettypes"],
    ["specialties", "/specialties"],
  ];
  const results = await Promise.allSettled(resources.map(([, path]) => apiRequest(path)));
  state.loadErrors = [];
  let successful = 0;
  results.forEach((result, index) => {
    const [key, path] = resources[index];
    if (result.status === "fulfilled") {
      state[key] = listFrom(result.value.data);
      successful += 1;
    } else {
      state[key] = [];
      state.loadErrors.push({ path, error: result.reason.message });
    }
  });
  setApiStatus(successful === resources.length);
  state.loading = false;

  if (state.selectedOwnerId && state.page === "owners") {
    try {
      const owner = await apiRequest(`/owners/${state.selectedOwnerId}`);
      state.selectedOwner = owner.data;
    } catch {
      state.selectedOwnerId = null;
      state.selectedOwner = null;
    }
  }
  render();
  if (!quiet && state.loadErrors.length && successful === 0) {
    toast("No fue posible cargar los datos de PetClinic. Verifica el estado de la API.", "error");
  }
}

function initials(value) {
  return String(value || "PC").trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("").toUpperCase();
}

function formatDate(value, options = { day: "numeric", month: "short", year: "numeric" }) {
  if (!value) return "—";
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(date.getTime())) return escapeHtml(value);
  return new Intl.DateTimeFormat("es-PE", options).format(date);
}

function todayIso() {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function ownerName(owner) {
  return `${owner?.firstName || ""} ${owner?.lastName || ""}`.trim() || "Propietario sin nombre";
}

function initialsColor(value) {
  const colors = ["#dff0e4", "#f4e9d7", "#e2edf1", "#f6e4df", "#e8e5f2"];
  const hash = String(value || "").split("").reduce((total, char) => total + char.charCodeAt(0), 0);
  return colors[hash % colors.length];
}

function avatarMarkup(label, small = false) {
  const safe = escapeHtml(label);
  return `<span class="avatar${small ? " avatar-small" : ""}" style="background:${initialsColor(label)}">${safe}</span>`;
}

function toast(copy, type = "success") {
  const node = document.createElement("div");
  node.className = `toast${type === "error" ? " error" : ""}`;
  node.innerHTML = `<span class="toast-mark">${type === "error" ? "!" : "✓"}</span><span>${escapeHtml(copy)}</span>`;
  toastRoot.append(node);
  window.setTimeout(() => node.remove(), 4200);
}

function setPage(page) {
  state.page = page;
  state.selectedOwnerId = null;
  state.selectedOwner = null;
  state.query = "";
  render();
}

function pageHeading(title, subtitle, action = "") {
  return `<div class="page-heading"><div><p class="eyebrow">${escapeHtml(pageNames[state.page] || "PetClinic")}</p><h1>${title}</h1><p>${subtitle}</p></div>${action ? `<div class="heading-actions">${action}</div>` : ""}</div>`;
}

function errorBanner() {
  if (!state.loadErrors.length) return "";
  const message = state.loadErrors.map((item) => `${item.path}: ${item.error}`).join(" · ");
  return `<div class="error-banner"><span><strong>Algunos datos no cargaron</strong>${escapeHtml(message)}</span><button class="secondary-button" data-action="refresh">Reintentar</button></div>`;
}

function render() {
  document.querySelector("#breadcrumb-current").textContent = state.selectedOwner
    ? "Ficha del propietario"
    : pageNames[state.page] || "Resumen";
  document.querySelectorAll(".nav-item[data-view]").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === state.page && !state.selectedOwnerId);
  });
  document.querySelector("#owner-nav-count").textContent = state.owners.length || "0";

  if (state.loading) {
    app.innerHTML = `<div class="page-heading"><div><p class="eyebrow">CONECTANDO CON PETCLINIC</p><h1>Preparando tu espacio</h1><p>Estamos consultando los datos actuales de la clínica.</p></div></div><div class="stats-grid">${Array.from({ length: 4 }, () => '<div class="skeleton"></div>').join("")}</div><div class="loading-card">Cargando información de la API…</div>`;
    return;
  }

  if (state.selectedOwnerId && state.selectedOwner) {
    app.innerHTML = `${errorBanner()}${renderOwnerDetail(state.selectedOwner)}`;
    return;
  }
  const views = {
    home: renderHome,
    owners: renderOwners,
    visits: renderVisits,
    vets: renderVets,
    catalogs: renderCatalogs,
  };
  app.innerHTML = `${errorBanner()}${(views[state.page] || renderHome)()}`;
  if (state.page === "owners") ownerRows();
}

function renderHome() {
  const owners = state.owners;
  const pets = state.pets;
  const visits = [...state.visits].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const activeOwners = [...owners].sort((a, b) => Number(b.id) - Number(a.id)).slice(0, 4);
  const nextVisits = visits.slice(0, 4);
  const heroIcon = `<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 34.2c-1.1 0-2.1-.4-3-1.2l-8.3-7.5a9 9 0 0 1 12.7-12.8l.6.6.6-.6a9 9 0 1 1 12.7 12.8L27 33c-.9.8-1.9 1.2-3 1.2h-4Z"/><circle cx="9.2" cy="11.3" r="3.2"/><circle cx="17.8" cy="6.8" r="3.2"/><circle cx="27" cy="7.2" r="3.2"/><circle cx="34.1" cy="13" r="3.2"/></svg>`;
  return `
    <section class="hero-card">
      <div class="hero-copy"><p class="eyebrow">TU CLÍNICA, EN ORDEN</p><h1>Un buen día empieza con buenos cuidados.</h1><p>Consulta las fichas, acompaña cada etapa y mantén todo el historial veterinario cerca.</p><button class="primary-button" data-view="owners">Ver propietarios <span class="table-arrow">→</span></button></div>
      <div class="hero-art" aria-hidden="true"><span class="hero-orbit"></span><span class="hero-paw">${heroIcon}</span><span class="hero-spark one">✦</span><span class="hero-spark two">✳</span></div>
    </section>
    <section class="stats-grid" aria-label="Indicadores de la clínica">
      <div class="stat-card"><span class="stat-icon green">♧</span><span class="stat-info"><span>Propietarios</span><strong>${owners.length}</strong><small>Fichas registradas</small></span></div>
      <div class="stat-card"><span class="stat-icon peach">♡</span><span class="stat-info"><span>Mascotas</span><strong>${pets.length}</strong><small>Pacientes de la clínica</small></span></div>
      <div class="stat-card"><span class="stat-icon gold">✳</span><span class="stat-info"><span>Veterinarios</span><strong>${state.vets.length}</strong><small>Equipo profesional</small></span></div>
      <div class="stat-card"><span class="stat-icon blue">◷</span><span class="stat-info"><span>Visitas</span><strong>${state.visits.length}</strong><small>Registros en el historial</small></span></div>
    </section>
    <section class="dashboard-grid">
      <div class="panel"><div class="panel-header"><div><h2 class="panel-title">Visitas recientes</h2><p class="panel-subtitle">Actividad registrada en la clínica</p></div><button class="text-button" data-view="visits">Ver historial →</button></div>
        ${nextVisits.length ? `<div class="appointment-list">${nextVisits.map((visit) => {
          const pet = pets.find((item) => Number(item.id) === Number(visit.petId));
          const owner = owners.find((item) => Number(item.id) === Number(pet?.ownerId));
          const date = visit.date ? new Date(`${visit.date}T12:00:00`) : null;
          return `<div class="appointment"><span class="date-chip"><strong>${date ? date.getDate() : "—"}</strong><small>${date ? new Intl.DateTimeFormat("es-PE", { month: "short" }).format(date).replace(".", "") : "s/f"}</small></span><span class="appointment-copy"><strong>${escapeHtml(visit.description || "Consulta veterinaria")}</strong><small>${escapeHtml(pet?.name || "Mascota")} · ${escapeHtml(owner ? ownerName(owner) : "Ficha no disponible")}</small></span><span class="appointment-time">${formatDate(visit.date, { day: "2-digit", month: "short" })}</span></div>`;
        }).join("")}</div>` : `<div class="empty-state"><strong>Todo tranquilo por aquí</strong>Aún no hay visitas registradas.</div>`}
      </div>
      <div class="panel"><div class="panel-header"><div><h2 class="panel-title">Nuevas fichas</h2><p class="panel-subtitle">Propietarios incorporados recientemente</p></div><button class="text-button" data-view="owners">Ver todos →</button></div>
        ${activeOwners.length ? `<div class="quick-list">${activeOwners.map((owner) => `<div class="quick-item">${avatarMarkup(initials(ownerName(owner)))}<span class="quick-main"><strong>${escapeHtml(ownerName(owner))}</strong><small>${escapeHtml(owner.city || "Ciudad no indicada")}</small></span><span class="quick-trailing">${(owner.pets || []).length} ${(owner.pets || []).length === 1 ? "mascota" : "mascotas"}</span></div>`).join("")}</div>` : `<div class="empty-state"><strong>Empieza creando una ficha</strong>Los propietarios aparecerán aquí.</div>`}
      </div>
    </section>`;
}

function ownerRows() {
  const query = state.query.trim().toLocaleLowerCase("es-PE");
  const filtered = state.owners.filter((owner) => {
    const text = [owner.firstName, owner.lastName, owner.city, owner.address, owner.telephone].join(" ").toLocaleLowerCase("es-PE");
    return text.includes(query);
  });
  const tbody = document.querySelector("#owner-rows");
  if (tbody) {
    tbody.innerHTML = filtered.length ? filtered.map((owner) => `
      <tr><td><div class="owner-cell">${avatarMarkup(initials(ownerName(owner)))}<span><strong>${escapeHtml(ownerName(owner))}</strong><small>Ficha #${escapeHtml(owner.id)}</small></span></div></td>
      <td>${escapeHtml(owner.city || "—")}</td><td>${escapeHtml(owner.telephone || "—")}</td><td><span class="pet-count">♡ ${((owner.pets || []).length)} ${((owner.pets || []).length) === 1 ? "mascota" : "mascotas"}</span></td>
      <td><button class="table-link" data-action="open-owner" data-id="${escapeHtml(owner.id)}">Abrir ficha <span class="table-arrow">→</span></button></td></tr>`).join("") : `<tr><td colspan="5"><div class="empty-state"><strong>No encontramos coincidencias</strong>Prueba con otro nombre, ciudad o teléfono.</div></td></tr>`;
    const count = document.querySelector("#owner-result-count");
    if (count) count.textContent = `${filtered.length} ${filtered.length === 1 ? "resultado" : "resultados"}`;
  }
}

function renderOwners() {
  const createAction = `<button class="primary-button" data-action="new-owner"><span class="button-plus">+</span> Nuevo propietario</button>`;
  return `${pageHeading("Propietarios", "Cada ficha reúne los datos de contacto y la historia de sus mascotas.", createAction)}
    <div class="toolbar"><label class="search-box"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 5 5"/></svg><input id="owner-search" type="search" placeholder="Buscar por nombre, ciudad o teléfono" value="${escapeHtml(state.query)}" autocomplete="off" aria-label="Buscar propietarios" /></label><span class="toolbar-spacer"></span><span class="result-count" id="owner-result-count">${state.owners.length} resultados</span></div>
    <section class="panel"><div class="table-wrap"><table><thead><tr><th>PROPIETARIO</th><th>CIUDAD</th><th>TELÉFONO</th><th>MASCOTAS</th><th></th></tr></thead><tbody id="owner-rows"></tbody></table></div><div class="table-footer"><span>Datos consultados directamente a Spring PetClinic REST</span><span>${state.owners.length} fichas</span></div></section>`;
}

function renderOwnerDetail(owner) {
  const pets = owner.pets || [];
  const petMarkup = pets.length ? pets.map((pet) => {
    const visits = pet.visits || [];
    const typeName = pet.type?.name || "Tipo sin indicar";
    return `<article class="pet-card"><div class="pet-card-top"><span class="pet-emoji">${typeName.toLowerCase().includes("dog") || typeName.toLowerCase().includes("perro") ? "🐕" : typeName.toLowerCase().includes("cat") || typeName.toLowerCase().includes("gato") ? "🐈" : "🐾"}</span><div class="pet-card-title"><strong>${escapeHtml(pet.name)}</strong><small>${escapeHtml(typeName)} · Nació ${formatDate(pet.birthDate)}</small></div><span class="pet-actions"><button class="small-icon-button" data-action="edit-pet" data-owner-id="${escapeHtml(owner.id)}" data-pet-id="${escapeHtml(pet.id)}" aria-label="Editar ${escapeHtml(pet.name)}" title="Editar mascota">✎</button><button class="small-icon-button" data-action="delete-pet" data-owner-id="${escapeHtml(owner.id)}" data-pet-id="${escapeHtml(pet.id)}" data-pet-name="${escapeHtml(pet.name)}" aria-label="Eliminar ${escapeHtml(pet.name)}" title="Eliminar mascota">×</button></span></div><div class="pet-badges"><span class="soft-badge">${visits.length} ${visits.length === 1 ? "visita" : "visitas"}</span><span class="soft-badge">ID ${escapeHtml(pet.id)}</span></div><p class="pet-visits">${visits.length ? `<strong>Última visita:</strong> ${escapeHtml(visits.slice().sort((a,b) => String(b.date).localeCompare(String(a.date)))[0].description || "Consulta")} · ${formatDate(visits.slice().sort((a,b) => String(b.date).localeCompare(String(a.date)))[0].date)}` : "Sin visitas registradas todavía."}</p><button class="visit-action" data-action="new-visit" data-owner-id="${escapeHtml(owner.id)}" data-pet-id="${escapeHtml(pet.id)}" data-pet-name="${escapeHtml(pet.name)}">+ Registrar visita</button></article>`;
  }).join("") : `<div class="empty-state panel"><strong>Esta ficha aún no tiene mascotas</strong>Agrega una mascota para iniciar su historial clínico.</div>`;

  return `<button class="detail-back" data-action="back-owners">← Volver a propietarios</button>
    <section class="detail-hero"><div class="detail-person">${avatarMarkup(initials(ownerName(owner)))}<span><h1>${escapeHtml(ownerName(owner))}</h1><p>Propietario · Ficha #${escapeHtml(owner.id)}</p></span></div><div class="detail-actions"><button class="secondary-button" data-action="edit-owner" data-id="${escapeHtml(owner.id)}">Editar ficha</button><button class="danger-button" data-action="delete-owner" data-id="${escapeHtml(owner.id)}">Eliminar</button></div></section>
    <section class="detail-info-grid"><div class="info-tile"><small>Teléfono</small><strong>${escapeHtml(owner.telephone || "No registrado")}</strong></div><div class="info-tile"><small>Ciudad</small><strong>${escapeHtml(owner.city || "No registrada")}</strong></div><div class="info-tile"><small>Dirección</small><strong>${escapeHtml(owner.address || "No registrada")}</strong></div></section>
    <div class="section-heading"><h2>Mascotas</h2><button class="secondary-button" data-action="new-pet" data-owner-id="${escapeHtml(owner.id)}"><span class="button-plus">+</span> Agregar mascota</button></div>
    <section class="pet-grid">${petMarkup}</section>`;
}

function visitRows(visits) {
  if (!visits.length) return `<tr><td colspan="6"><div class="empty-state"><strong>No hay visitas registradas</strong>Las nuevas consultas aparecerán en este historial.</div></td></tr>`;
  const pets = new Map(state.pets.map((pet) => [Number(pet.id), pet]));
  const owners = new Map(state.owners.map((owner) => [Number(owner.id), owner]));
  return visits.map((visit) => {
    const pet = pets.get(Number(visit.petId));
    const owner = owners.get(Number(pet?.ownerId));
    return `<tr><td>${formatDate(visit.date)}</td><td><div class="owner-cell">${avatarMarkup(initials(pet?.name || "P"))}<span><strong>${escapeHtml(pet?.name || "Mascota")}</strong><small>${escapeHtml(owner ? ownerName(owner) : "Propietario no disponible")}</small></span></div></td><td class="description-cell">${escapeHtml(visit.description || "Consulta veterinaria")}</td><td><span class="status-badge">Registrada</span></td><td>#${escapeHtml(visit.id)}</td><td><span class="pet-actions"><button class="small-icon-button" data-action="edit-visit" data-id="${escapeHtml(visit.id)}" aria-label="Editar visita ${escapeHtml(visit.id)}" title="Editar visita">✎</button><button class="small-icon-button" data-action="delete-visit" data-id="${escapeHtml(visit.id)}" data-description="${escapeHtml(visit.description || "la visita")}" aria-label="Eliminar visita ${escapeHtml(visit.id)}" title="Eliminar visita">×</button></span></td></tr>`;
  }).join("");
}

function renderVisits() {
  const visits = [...state.visits].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  return `${pageHeading("Visitas", "Historial de consultas vinculadas a cada mascota y su propietario.", `<span class="status-badge">${visits.length} ${visits.length === 1 ? "registro" : "registros"}</span>`)}
    <section class="panel visit-table"><div class="panel-header"><div><h2 class="panel-title">Historial de atención</h2><p class="panel-subtitle">Consulta y administra las visitas registradas.</p></div></div><div class="table-wrap"><table><thead><tr><th>FECHA</th><th>PACIENTE</th><th>DESCRIPCIÓN</th><th>ESTADO</th><th>ID</th><th></th></tr></thead><tbody>${visitRows(visits)}</tbody></table></div><div class="table-footer"><span>Para registrar una visita, abre la ficha de la mascota.</span><span>${visits.length} registros</span></div></section>`;
}

function renderVets() {
  const vets = [...state.vets].sort((a, b) => String(a.lastName).localeCompare(String(b.lastName)));
  return `${pageHeading("Veterinarios", "Conoce al equipo clínico y las especialidades disponibles.", `<span class="status-badge">${vets.length} profesionales</span>`)}
    ${vets.length ? `<section class="vet-grid">${vets.map((vet) => `<article class="vet-card"><div class="vet-card-top">${avatarMarkup(initials(`${vet.firstName} ${vet.lastName}`))}<span><strong>${escapeHtml(`${vet.firstName} ${vet.lastName}`)}</strong><small>Veterinario · ID ${escapeHtml(vet.id)}</small></span></div><div class="vet-divider"></div><span class="vet-card-label">Especialidades</span><div class="vet-specialties">${(vet.specialties || []).length ? vet.specialties.map((specialty) => `<span class="specialty-chip">${escapeHtml(specialty.name)}</span>`).join("") : `<span class="specialty-chip">General</span>`}</div></article>`).join("")}</section>` : `<div class="empty-state panel"><strong>No se encontraron veterinarios</strong>Revisa la conexión con la API e inténtalo de nuevo.</div>`}`;
}

function renderCatalogs() {
  return `${pageHeading("Catálogos", "Listas de referencia que utiliza el registro de mascotas y el equipo médico.")}
    <section class="catalog-grid"><article class="catalog-card"><h2>Tipos de mascota</h2><p>GET /api/pettypes · ${state.petTypes.length} opciones</p><div class="catalog-chips">${state.petTypes.map((item) => `<span class="catalog-chip">${escapeHtml(item.name)} <span>#${escapeHtml(item.id)}</span></span>`).join("") || `<span class="soft-badge">Sin opciones</span>`}</div></article>
    <article class="catalog-card"><h2>Especialidades</h2><p>GET /api/specialties · ${state.specialties.length} opciones</p><div class="catalog-chips">${state.specialties.map((item) => `<span class="catalog-chip">${escapeHtml(item.name)} <span>#${escapeHtml(item.id)}</span></span>`).join("") || `<span class="soft-badge">Sin opciones</span>`}</div></article></section>`;
}

function fieldMarkup({ name, label, value = "", type = "text", required = true, full = false, placeholder = "", hint = "", options = [], max = "", pattern = "", inputmode = "" }) {
  const common = `${required ? "required" : ""} ${max ? `maxlength="${escapeHtml(max)}"` : ""} ${pattern ? `pattern="${escapeHtml(pattern)}"` : ""} ${inputmode ? `inputmode="${escapeHtml(inputmode)}"` : ""}`;
  let control;
  if (type === "select") {
    control = `<select id="field-${escapeHtml(name)}" name="${escapeHtml(name)}" ${required ? "required" : ""}><option value="">Selecciona una opción</option>${options.map((option) => `<option value="${escapeHtml(option.value)}" ${String(option.value) === String(value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("")}</select>`;
  } else if (type === "textarea") {
    control = `<textarea id="field-${escapeHtml(name)}" name="${escapeHtml(name)}" placeholder="${escapeHtml(placeholder)}" ${common}>${escapeHtml(value)}</textarea>`;
  } else {
    control = `<input id="field-${escapeHtml(name)}" name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}" ${common} />`;
  }
  return `<div class="form-field${full ? " full" : ""}"><label for="field-${escapeHtml(name)}">${escapeHtml(label)}${required ? " *" : ""}</label>${control}${hint ? `<span class="field-hint">${escapeHtml(hint)}</span>` : ""}</div>`;
}

function openForm({ title, subtitle, fields, submitLabel, onSubmit }) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop"><form class="modal-card" id="data-form"><div class="modal-head"><span><h2>${escapeHtml(title)}</h2><p>${escapeHtml(subtitle)}</p></span><button type="button" class="modal-close" data-action="close-modal" aria-label="Cerrar">×</button></div><div class="form-grid">${fields}</div><div class="form-error" id="form-error"></div><div class="modal-footer"><button type="button" class="secondary-button" data-action="close-modal">Cancelar</button><button type="submit" class="primary-button" id="form-submit">${escapeHtml(submitLabel)}</button></div></form></div>`;
  const form = modalRoot.querySelector("#data-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const button = modalRoot.querySelector("#form-submit");
    const errorBox = modalRoot.querySelector("#form-error");
    button.disabled = true;
    button.textContent = "Guardando…";
    errorBox.classList.remove("visible");
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      await onSubmit(values);
      modalRoot.innerHTML = "";
    } catch (error) {
      errorBox.textContent = `HTTP ${error.status || "—"} · ${error.message}`;
      errorBox.classList.add("visible");
      button.disabled = false;
      button.textContent = submitLabel;
    }
  });
  const firstInput = modalRoot.querySelector("input, select, textarea");
  firstInput?.focus();
}

function ownerForm(owner = null) {
  const fields = [
    fieldMarkup({ name: "firstName", label: "Nombres", value: owner?.firstName || "", max: "30", pattern: "[\\p{L}]+([ '-][\\p{L}]+){0,2}", placeholder: "Ana" }),
    fieldMarkup({ name: "lastName", label: "Apellidos", value: owner?.lastName || "", max: "30", pattern: "[\\p{L}]+([ '-][\\p{L}]+){0,2}\\.?", placeholder: "Rojas" }),
    fieldMarkup({ name: "telephone", label: "Teléfono", value: owner?.telephone || "", max: "10", pattern: "[0-9]{10}", inputmode: "numeric", placeholder: "9876543210", hint: "10 dígitos, sin espacios ni guiones." }),
    fieldMarkup({ name: "city", label: "Ciudad", value: owner?.city || "", max: "80", placeholder: "Lima" }),
    fieldMarkup({ name: "address", label: "Dirección", value: owner?.address || "", max: "255", full: true, placeholder: "Av. Ejemplo 123" }),
  ].join("");
  openForm({
    title: owner ? "Editar propietario" : "Nuevo propietario",
    subtitle: owner ? "Actualiza los datos de esta ficha." : "Registra a una persona y luego agrega sus mascotas.",
    fields,
    submitLabel: owner ? "Guardar cambios" : "Crear ficha",
    onSubmit: async (values) => {
      const response = await apiRequest(owner ? `/owners/${owner.id}` : "/owners", {
        method: owner ? "PUT" : "POST",
        body: values,
      });
      if (owner) {
        await refreshData({ quiet: true });
      } else {
        await refreshData({ quiet: true });
      }
      toast(`${owner ? "Propietario actualizado" : "Propietario creado"} · HTTP ${response.status}`);
    },
  });
}

function petForm(ownerId, pet = null) {
  const selectedTypeId = pet?.type?.id ?? "";
  const fields = [
    fieldMarkup({ name: "name", label: "Nombre de la mascota", value: pet?.name || "", max: "30", full: true, placeholder: "Luna" }),
    fieldMarkup({ name: "birthDate", label: "Fecha de nacimiento", value: pet?.birthDate || "", type: "date", hint: "La fecha no puede ser futura." }),
    fieldMarkup({ name: "typeId", label: "Tipo", type: "select", value: selectedTypeId, options: state.petTypes.map((type) => ({ value: type.id, label: type.name })) }),
  ].join("");
  openForm({
    title: pet ? "Editar mascota" : "Agregar mascota",
    subtitle: pet ? "Actualiza los datos del paciente." : "Añade un paciente a la ficha de su propietario.",
    fields,
    submitLabel: pet ? "Guardar cambios" : "Agregar mascota",
    onSubmit: async (values) => {
      const type = state.petTypes.find((item) => Number(item.id) === Number(values.typeId));
      if (!type) throw new Error("Selecciona un tipo de mascota válido.");
      const payload = { name: values.name.trim(), birthDate: values.birthDate, type: { id: Number(type.id), name: type.name } };
      const path = pet ? `/pets/${pet.id}` : `/owners/${ownerId}/pets`;
      const response = await apiRequest(path, { method: pet ? "PUT" : "POST", body: payload });
      await refreshData({ quiet: true });
      toast(`${pet ? "Mascota actualizada" : "Mascota agregada"} · HTTP ${response.status}`);
    },
  });
  const dateInput = modalRoot.querySelector('[name="birthDate"]');
  if (dateInput) dateInput.max = todayIso();
}

function visitForm(ownerId, petId, petName = "la mascota", visit = null) {
  const fields = [
    fieldMarkup({ name: "date", label: "Fecha de la visita", type: "date", value: visit?.date || todayIso() }),
    fieldMarkup({ name: "description", label: "Motivo o tratamiento", type: "textarea", value: visit?.description || "", full: true, max: "255", placeholder: "Control general, vacunas…" }),
  ].join("");
  openForm({
    title: visit ? "Editar visita" : "Registrar visita",
    subtitle: visit ? "Actualiza los datos del registro." : `Añade una consulta al historial de ${petName}.`,
    fields,
    submitLabel: visit ? "Guardar cambios" : "Guardar visita",
    onSubmit: async (values) => {
      const response = await apiRequest(visit ? `/visits/${visit.id}` : `/owners/${ownerId}/pets/${petId}/visits`, {
        method: visit ? "PUT" : "POST",
        body: { date: values.date, description: values.description.trim() },
      });
      await refreshData({ quiet: true });
      toast(`${visit ? "Visita actualizada" : "Visita registrada"} · HTTP ${response.status}`);
    },
  });
}

function openConfirm({ title, copy, confirmLabel = "Eliminar", onConfirm }) {
  modalRoot.innerHTML = `<div class="modal-backdrop" data-action="modal-backdrop"><section class="modal-card modal-small"><div class="modal-head"><span><h2>${escapeHtml(title)}</h2><p>Esta acción se enviará a PetClinic REST.</p></span><button class="modal-close" data-action="close-modal" aria-label="Cerrar">×</button></div><p class="confirm-copy">${escapeHtml(copy)}</p><div class="form-error" id="form-error"></div><div class="modal-footer"><button class="secondary-button" data-action="close-modal">Cancelar</button><button class="danger-button" id="confirm-action">${escapeHtml(confirmLabel)}</button></div></section></div>`;
  modalRoot.querySelector("#confirm-action").addEventListener("click", async () => {
    const button = modalRoot.querySelector("#confirm-action");
    const errorBox = modalRoot.querySelector("#form-error");
    button.disabled = true;
    button.textContent = "Procesando…";
    try {
      await onConfirm();
      modalRoot.innerHTML = "";
    } catch (error) {
      errorBox.textContent = `HTTP ${error.status || "—"} · ${error.message}`;
      errorBox.classList.add("visible");
      button.disabled = false;
      button.textContent = confirmLabel;
    }
  });
}

async function showOwner(id) {
  try {
    const response = await apiRequest(`/owners/${id}`);
    state.selectedOwnerId = Number(id);
    state.selectedOwner = response.data;
    state.page = "owners";
    render();
  } catch (error) {
    toast(`No se pudo abrir la ficha · ${error.message}`, "error");
  }
}

async function deleteOwner(id) {
  const owner = state.owners.find((item) => Number(item.id) === Number(id));
  openConfirm({
    title: "Eliminar propietario",
    copy: `¿Quieres eliminar la ficha de ${owner ? ownerName(owner) : `#${id}`}? La API decidirá si la operación es válida según sus relaciones.`,
    onConfirm: async () => {
      const response = await apiRequest(`/owners/${id}`, { method: "DELETE" });
      state.selectedOwnerId = null;
      state.selectedOwner = null;
      await refreshData({ quiet: true });
      toast(`Propietario eliminado · HTTP ${response.status}`);
    },
  });
}

async function deletePet(ownerId, petId, petName) {
  openConfirm({
    title: "Eliminar mascota",
    copy: `¿Quieres eliminar a ${petName}? La operación quitará su ficha de PetClinic.`,
    onConfirm: async () => {
      const response = await apiRequest(`/pets/${petId}`, { method: "DELETE" });
      await refreshData({ quiet: true });
      toast(`Mascota eliminada · HTTP ${response.status}`);
    },
  });
}

async function deleteVisit(visitId, description) {
  openConfirm({
    title: "Eliminar visita",
    copy: `¿Quieres eliminar el registro “${description}”? Esta acción quitará la visita del historial.`,
    onConfirm: async () => {
      const response = await apiRequest(`/visits/${visitId}`, { method: "DELETE" });
      await refreshData({ quiet: true });
      toast(`Visita eliminada · HTTP ${response.status}`);
    },
  });
}

document.addEventListener("click", async (event) => {
  const viewButton = event.target.closest("[data-view]");
  if (viewButton) {
    event.preventDefault();
    setPage(viewButton.dataset.view);
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  if (action === "modal-backdrop" && event.target === button) { modalRoot.innerHTML = ""; return; }
  if (action === "close-modal") { modalRoot.innerHTML = ""; return; }
  if (action === "refresh") { await refreshData(); return; }
  if (action === "new-owner") { ownerForm(); return; }
  if (action === "open-owner") { await showOwner(button.dataset.id); return; }
  if (action === "back-owners") { state.selectedOwnerId = null; state.selectedOwner = null; render(); return; }
  if (action === "edit-owner") { ownerForm(state.selectedOwner); return; }
  if (action === "delete-owner") { deleteOwner(button.dataset.id); return; }
  if (action === "new-pet") { petForm(button.dataset.ownerId); return; }
  if (action === "edit-pet") {
    const pet = state.selectedOwner?.pets?.find((item) => Number(item.id) === Number(button.dataset.petId));
    if (pet) petForm(button.dataset.ownerId, pet);
    return;
  }
  if (action === "delete-pet") { deletePet(button.dataset.ownerId, button.dataset.petId, button.dataset.petName || "esta mascota"); return; }
  if (action === "new-visit") { visitForm(button.dataset.ownerId, button.dataset.petId, button.dataset.petName || "la mascota"); }
  if (action === "edit-visit") {
    try {
      const response = await apiRequest(`/visits/${button.dataset.id}`);
      const pet = state.pets.find((item) => Number(item.id) === Number(response.data.petId));
      visitForm(null, response.data.petId, pet?.name || "la mascota", response.data);
    } catch (error) {
      toast(`No se pudo abrir la visita · ${error.message}`, "error");
    }
    return;
  }
  if (action === "delete-visit") { deleteVisit(button.dataset.id, button.dataset.description || "la visita"); }
});

document.addEventListener("input", (event) => {
  if (event.target.matches("#owner-search")) {
    state.query = event.target.value;
    ownerRows();
  }
});

document.querySelector("#refresh-button").addEventListener("click", () => refreshData());

refreshData();
