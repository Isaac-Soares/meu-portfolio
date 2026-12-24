import { portfolioData as data } from './data.js'
import { L } from '../core/i18n.js'

// O que cada objeto do quarto conta sobre o Isaac, em português e inglês. Os ids batem com a
// propriedade `interact` definida no Blender (tools/blender/build_room.py).
// Textos marcados com "EDITAR" são provisórios: troque pelo que for verdade para você.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const link = (href, label) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(label)}</a>`

/** `label` e `hint` como [pt, en] viram propriedades que respondem no idioma atual. */
function item({ label, hint, ...rest }) {
  return Object.defineProperties(rest, {
    label: { get: () => L(...label), enumerable: true },
    hint: { get: () => L(...[].concat(typeof hint === 'function' ? hint() : hint)), enumerable: true },
  })
}

export const ROOM_ITEMS = {
  computer: item({ label: ['Computador', 'Computer'], hint: ['Entrar no IsaacOS', 'Enter IsaacOS'] }),
  frame_avatar: item({
    label: ['Sobre mim', 'About me'],
    hint: ['Quem é o Isaac', 'Who Isaac is'],
    card: () => ({
      kicker: '> WHO_AM_I',
      title: data.name,
      body: `
        <p class="card__lead">${esc(data.title)} · ${esc(data.age)} ${L('anos', 'y/o')} · ${esc(data.location)}</p>
        <p>${esc(data.bio)}</p>
        <ul class="card__tags">${data.skills.languages.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`,
      actions: [{ label: L('Abrir About_ME.txt no PC', 'Open About_ME.txt on the PC'), event: 'os:enter' }],
    }),
  }),
  books: item({
    label: ['Certificados', 'Certificates'],
    hint: () => [`${data.certifications.length} cursos concluídos`, `${data.certifications.length} courses completed`],
    card: () => ({
      kicker: '> CERTIFICATIONS',
      title: L('Estante de certificados', 'Certificate shelf'),
      body: `<ul class="card__list">${data.certifications
        .map((c) => `<li>${link(c.link, c.name)}<span>${esc(c.issuer)} · ${esc(c.duration)} · ${esc(c.date)}</span></li>`)
        .join('')}</ul>`,
    }),
  }),
  trophy: item({
    label: ['Projetos', 'Projects'],
    hint: ['O que já construí', "What I've built"],
    card: () => ({
      kicker: '> PROJECTS',
      title: L('Prateleira de conquistas', 'Achievement shelf'),
      body: `<ul class="card__list">${data.projects
        .map(
          (p) => `<li><strong>${esc(p.emoji ?? '')} ${esc(p.name)}</strong><span>${esc(p.subtitle ?? p.type ?? '')}</span>
          <span class="card__links">${p.github ? link(p.github, 'GitHub') : ''}${p.demo ? link(p.demo, L('Ver online', 'Live demo')) : ''}</span></li>`,
        )
        .join('')}</ul>`,
      actions: [{ label: L('Ver detalhes no IsaacOS', 'See details in IsaacOS'), event: 'os:enter' }],
    }),
  }),
  guitar_lp: item({
    label: ['Les Paul', 'Les Paul'],
    hint: ['Música', 'Music'],
    card: () => ({
      kicker: '> MUSIC.exe',
      title: L('Les Paul preta', 'Black Les Paul'),
      // EDITAR: conte a história real da guitarra.
      body: L(
        '<p>Quando o código trava, a guitarra destrava. Música é o meu jeito de recarregar a cabeça entre um projeto e outro.</p>',
        '<p>When the code freezes, the guitar unfreezes me. Music is how I recharge between one project and the next.</p>',
      ),
    }),
  }),
  guitar_strat: item({
    label: ['Stratocaster', 'Stratocaster'],
    hint: ['Música', 'Music'],
    card: () => ({
      kicker: '> MUSIC.exe',
      title: L('Strato sunburst', 'Sunburst Strat'),
      // EDITAR: conte a história real da guitarra.
      body: L(
        '<p>A segunda guitarra da parede. Timbre limpo para os dias de estudo, distorção para os dias de deploy.</p>',
        '<p>The second guitar on the wall. Clean tone for study days, distortion for deploy days.</p>',
      ),
    }),
  }),
  helmets: item({
    label: ['Capacetes', 'Helmets'],
    hint: ['Hobbies', 'Hobbies'],
    card: () => ({
      kicker: '> HOBBIES',
      title: L('Capacetes', 'Helmets'),
      // EDITAR: qual é a história dos capacetes?
      body: `<p>${L('Fora da tela também tem aceleração.', 'There is acceleration off-screen too.')} ${esc(data.skills.soft[0])}.</p>`,
    }),
  }),
  door: item({
    label: ['Contato', 'Contact'],
    hint: ['Fale comigo', 'Get in touch'],
    card: () => ({
      kicker: '> CONTACT_ME',
      title: L('Bate na porta', 'Knock on the door'),
      body: `<ul class="card__contacts">${data.contact.map((c) => `<li>${link(c.href, `${c.icon} ${c.label}`)}</li>`).join('')}</ul>`,
    }),
  }),
  window: item({
    label: ['Janela', 'Window'],
    hint: ['A cidade lá fora', 'The city outside'],
    card: () => ({
      kicker: '> LOCATION',
      title: data.location,
      body: L(
        `<p>Estudando Ciência da Computação no ${esc(data.university)}. Lá fora a cidade dorme; aqui dentro o código compila.</p>`,
        `<p>Studying Computer Science at ${esc(data.university)}. Outside the city sleeps; in here the code compiles.</p>`,
      ),
    }),
  }),
  bed: item({
    label: ['Cama', 'Bed'],
    hint: ['Descansar', 'Take a break'],
    sit: { height: 0.575, inset: -0.11 }, // altura do colchão e onde ficam os pés (negativo = fora da cama) (m)
    card: () => ({
      kicker: '> sleep(8h)',
      title: L('Modo descanso', 'Rest mode'),
      body: L('<p>Até programador dorme. Às vezes.</p>', '<p>Even programmers sleep. Sometimes.</p>'),
    }),
  }),
  ac: item({
    label: ['Ar-condicionado', 'Air conditioner'],
    hint: ['18 °C', '18 °C'],
    card: () => ({
      kicker: '> CLIMATE',
      title: L('18 °C, sempre', '18 °C, always'),
      body: L(
        '<p>Requisito não funcional para programar no Brasil.</p>',
        '<p>A non-functional requirement for coding in Brazil.</p>',
      ),
    }),
  }),
  frame_photo: item({
    label: ['Porta-retrato', 'Photo frame'],
    hint: ['Eu, sem pixels', 'Me, no pixels'],
    card: () => ({
      kicker: '> PHOTO.jpg',
      title: L('Eu, versão sem pixels', 'Me, the no-pixel version'),
      body: `<p>${esc(data.name)}, ${esc(data.age)} ${L('anos', 'years old')}. ${esc(data.skills.soft[3])}.</p>`,
    }),
  }),
  pc_tower: item({ label: ['Gabinete RGB', 'RGB PC case'], hint: ['Trocar a cor do LED', 'Change the LED color'], action: 'led:cycle' }),
}
