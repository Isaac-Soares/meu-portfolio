/* =========================================================
   RENDER-DESKTOP.JS
   Renderiza certificados e projetos dinamicamente na versão
   Desktop usando o mesmo portfolioData da versão mobile.
   Depende de: data.js (deve ser carregado ANTES deste script)
   ========================================================= */

document.addEventListener('DOMContentLoaded', () => {

  /* ---------------------------------------------------------
     1) RENDERIZAÇÃO DOS CERTIFICADOS (About_Me.txt)
  --------------------------------------------------------- */
  function renderCertifications() {
    const container = document.getElementById('cert-list-container');
    if (!container) return;

    const html = portfolioData.certifications.map(cert => {
      const icon = cert.inProgress ? '🎓' : '📜';

      // Se não tiver link (ex: em progresso), renderiza sem <a>, só texto
      const nameHTML = cert.link
        ? `<a href="${cert.link}" target="_blank" class="cert-name">${cert.name}</a>`
        : `<span class="cert-name" style="color:#888; cursor:default;">${cert.name}</span>`;

      return `
        <div class="cert-item">
          <span class="cert-icon">${icon}</span>
          <div class="cert-details">
            ${nameHTML}
            <p class="cert-issuer">${cert.issuer}</p>
            <p class="cert-meta">Completed: ${cert.date} • Duration: ${cert.duration}</p>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  }

  /* ---------------------------------------------------------
     2) RENDERIZAÇÃO DA LISTA DE PROJETOS (File Explorer)
  --------------------------------------------------------- */
  function renderProjectList() {
    const container = document.getElementById('project-list-container');
    if (!container) return;

    const html = portfolioData.projects.map(project => {
      return `
        <div class="project-list-item" data-project-id="${project.id}">
          <div class="project-item-icon">📁</div>
          <div class="project-item-info">
            <span class="project-item-name">${project.name}</span>
            <span class="project-tag" style="background:${project.tagColor}; color:#000;">${project.type}</span>
          </div>
        </div>
      `;
    }).join('');

    container.innerHTML = html;
  }

  /* ---------------------------------------------------------
     3) POPULAR A JANELA DE DETALHES COM UM PROJETO ESPECÍFICO
  --------------------------------------------------------- */
  function renderProjectDetails(projectId) {
    const project = portfolioData.projects.find(p => p.id === projectId);
    if (!project) return;

    // Header
    document.getElementById('detail-header-title').textContent = `ℹ️ Properties: ${project.name}`;

    // Sidebar (avatar, nome, subtítulo)
    document.getElementById('detail-emoji').textContent = project.emoji;
    document.getElementById('detail-name').textContent = project.name;
    document.getElementById('detail-subtitle').textContent = project.subtitle;

    // Badges de tecnologia
    const stackContainer = document.getElementById('detail-stack');
    stackContainer.innerHTML = project.stack.map(tech => `
        <span class="badge" style="background:${tech.color}; color:${tech.textColor || '#000'};">${tech.label}</span>
    `).join('');

    // Botões de ação (GitHub / Demo) — omite Demo se não houver link
    const buttonsContainer = document.getElementById('detail-buttons');
    let buttonsHTML = '';
    if (project.github) {
      buttonsHTML += `
        <a href="${project.github}" target="_blank" class="btn-project github-btn">
          🐙 View Code on GitHub
        </a>
      `;
    }
    if (project.demo) {
      buttonsHTML += `
        <a href="${project.demo}" target="_blank" class="btn-project demo-btn">
          ⚡ Live Demo
        </a>
      `;
    }
    buttonsContainer.innerHTML = buttonsHTML;

    // Descrição
    document.getElementById('detail-about').textContent = project.about;

    // Features (lista) — esconde o título se não houver features
    const featuresTitle = document.getElementById('detail-features-title');
    const featuresList = document.getElementById('detail-features');
    if (project.features && project.features.length > 0) {
      featuresTitle.style.display = '';
      featuresList.innerHTML = project.features.map(f => `<li>${f}</li>`).join('');
    } else {
      featuresTitle.style.display = 'none';
      featuresList.innerHTML = '';
    }

    // Desafio técnico — esconde se vazio
    const challengeTitle = document.getElementById('detail-challenge-title');
    const challengeEl = document.getElementById('detail-challenge');
    if (project.challenge) {
      challengeTitle.style.display = '';
      challengeEl.style.display = '';
      challengeEl.querySelector('em').textContent = `"${project.challenge}"`;
    } else {
      challengeTitle.style.display = 'none';
      challengeEl.style.display = 'none';
    }
  }

  /* ---------------------------------------------------------
     4) LISTENER DE CLIQUE NOS ITENS DE PROJETO (delegação)
  --------------------------------------------------------- */
  function initProjectClickListener() {
    const listContainer = document.getElementById('project-list-container');
    const winProjects = document.getElementById('win-projects');
    const winDetalhes = document.getElementById('win-detalhes-projeto');

    if (!listContainer) return;

    // Delegação de evento: funciona mesmo com itens criados dinamicamente
    listContainer.addEventListener('click', (e) => {
      const item = e.target.closest('.project-list-item');
      if (!item) return;

      const projectId = item.getAttribute('data-project-id');
      if (!projectId) return;

      renderProjectDetails(projectId);

      if (winProjects) winProjects.classList.remove('open');
      if (winDetalhes) winDetalhes.classList.add('open');
    });

    // Botão de fechar detalhes → volta para a lista
    const btnCloseDetails = document.getElementById('close-details');
    if (btnCloseDetails) {
      btnCloseDetails.addEventListener('click', (e) => {
        e.stopPropagation();
        if (winDetalhes) winDetalhes.classList.remove('open');
        if (winProjects) winProjects.classList.add('open');
      });
    }
  }

  /* ---------------------------------------------------------
     INIT — roda tudo na ordem certa
  --------------------------------------------------------- */
  if (typeof portfolioData === 'undefined') {
    console.error('❌ portfolioData não encontrado. Verifique se data.js foi carregado antes deste script.');
    return;
  }

  renderCertifications();
  renderProjectList();
  initProjectClickListener();
});