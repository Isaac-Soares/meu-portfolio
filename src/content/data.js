import { lang } from '../core/i18n.js'

// Fonte única de conteúdo — copiado de legacy/js/data.js (IsaacOS 2D), em inglês (EN).
// A versão em português (PT, no fim do arquivo) só troca os textos; links, datas e cores vêm do EN.
const EN = {
  name: "Isaac Soares",
  title: "Full Stack Developer",
  age: 19,
  location: "Brazil 🇧🇷",
  university: "CEUB (Comp. Science)",

  contact: [
    { label: "Email", icon: "📧", href: "mailto:isaacfariasoares@gmail.com" },
    { label: "LinkedIn", icon: "💼", href: "https://www.linkedin.com/in/isaac-faria-soares/?trk=public-profile-join-page" },
    { label: "GitHub", icon: "📂", href: "https://github.com/Isaac-Soares" },
    { label: "YouTube", icon: "🎥", href: "https://youtube.com/@s1fhs?si=G-rhwa64WC622evd" }
  ],

  bio: "Hello! I am a Computer Science student at CEUB, deeply passionate about software engineering and technology. My goal is to become a high-performance Full Stack Developer. I thrive on solving complex logical problems and building applications from the ground up, ensuring both efficient back-end architecture and intuitive front-end user experiences.",

  skills: {
    languages: ["HTML5", "CSS3", "JavaScript", "Python", "Java"],
    tools: ["Git", "GitHub", "VS Code", "Netlify"],
    soft: [
      "Advanced Video Editing & Content Creation (YouTube)",
      "Agile Learning & Strong Problem-Solving Logic",
      "Time Management & Project Organization",
      "Languages: Native Portuguese, Advanced English & Spanish"
    ]
  },

  certifications: [
    {
      name: "Django: templates and best practices",
      issuer: "Alura",
      date: "07/08/2026",
      duration: "8h",
      link: "https://drive.google.com/file/d/1Oe63GlDUCqHlFXxKnx2ZA0cf7AJKoh3s/view?usp=drive_link"
    },
    {
      name: "Flask: developing APIs and web applications with MongoDB",
      issuer: "Alura",
      date: "31/07/2026",
      duration: "12h",
      link: "https://drive.google.com/file/d/1oU_gYNu3lodF2kp4QkXMWhjyuGoeDXXl/view?usp=drive_link"
    },
    {
      name: "Python: Data Persistence with Files, Databases, and REST APIs",
      issuer: "Alura",
      date: "30/06/2026",
      duration: "14h",
      link: "https://drive.google.com/file/d/1Zm26ra1_k7a3CUOUFvBZhSsdNPA7616_/view?usp=drive_link"
    },
    {
      name: "Praticando Python: Strings e Regex",
      issuer: "Alura",
      date: "01/07/2026",
      duration: "4h",
      link: "https://drive.google.com/file/d/1IWcxLlN5hwqHMaPLySjwnRLTuMjN7JTT/view?usp=drive_link"
    },
    {
      name: "Networks and Protocols: Fundamentals of Web",
      issuer: "Alura",
      date: "24/05/2026",
      duration: "20h",
      link: "https://drive.google.com/file/d/1GUUHzsaipVI41egv_zrRJTNMGJci0iug/view?usp=drive_link"
    },
    {
      name: "Practicing Python: lists and tuples",
      issuer: "Alura",
      date: "20/05/2026",
      duration: "4h",
      link: "https://drive.google.com/file/d/1Lpg2POpkvkGDpzqaeQgdp7qkuJsmK613/view?usp=drive_link"
    },
    {
      name: "Practicing Python: working with projects",
      issuer: "Alura",
      date: "20/05/2026",
      duration: "4h",
      link: "https://drive.google.com/file/d/1akuEO1q7ykO7o82sSIBqBVZSRQEMmChl/view?usp=drive_link"
    }
  ],

  projects: [
    {
      id: "chateau-noir",
      name: "Château Noir",
      emoji: "🍽️",
      type: "Front-end",
      tagColor: "#4af626",
      subtitle: "High-Performance Front-end Web Application",
      stack: [
        { label: "HTML5", color: "#e34c26" },
        { label: "CSS3", color: "#264de4" },
        { label: "JavaScript", color: "#f0db4f" },
        { label: "Bootstrap 5", color: "#7952b3" }
      ],
      about: "An institutional website developed with a focus on responsiveness, Bootstrap components, and JavaScript interactions, representing a fictional French restaurant named Château Noir.",
      features: [
        "<strong>Dynamic Menu:</strong> Interactive system with a shopping cart integrated using JavaScript.",
        "<strong>Augmented Reality Modal:</strong> Interactive QR Code display for extra features and mobile engagement."
      ],
      challenge: "One of the main challenges in this project was managing the dynamic shopping cart state across different sections of the menu without a framework. I solved this by implementing a centralized JavaScript state logic and optimizing DOM manipulation, ensuring the UI updated instantly and smoothly for the user.",
      github: "https://github.com/Isaac-Soares/chateau-Noir",
      demo: "https://693303de9520bf00c3f5631f--golden-kitten-1d99c8.netlify.app"
    },
    {
      id: "stylesync-api",
      name: "StyleSync API",
      emoji: "🛍️",
      type: "Back-end",
      tagColor: "#00ADB5",
      subtitle: "RESTful API with Flask, MongoDB & JWT Authentication",
      stack: [
        { label: "Python", color: "#3776AB" },
        { label: "Flask", color: "#d17878", textColor: "#050505" },
        { label: "MongoDB", color: "#47A248" },
        { label: "JWT", color: "#D63AFF" }
      ],
      about: "A RESTful API built with Flask and MongoDB, designed with a focus on organization, modularity, security and scalability. Implements the Application Factory pattern, JWT-based authentication, and automated testing.",
      features: [
        "<strong>Application Factory Pattern:</strong> Modular structure via create_app(), enabling multiple environments and easier testing.",
        "<strong>JWT Authentication:</strong> Custom @token_required decorator protecting private routes, with handling for expired, invalid and malformed tokens.",
        "<strong>In-Memory CSV Processing:</strong> Imports and processes CSV files directly in memory, reducing unnecessary disk I/O.",
        "<strong>Automated Testing:</strong> Test suite built with Pytest covering utility functions and business rules."
      ],
      challenge: "Structuring the API around the Application Factory pattern to keep the codebase modular and testable was the core architectural decision. Combined with environment variables for sensitive configs (via python-dotenv), this made the project scalable and safe to deploy without exposing credentials.",
      github: "https://github.com/Isaac-Soares/stylesync-api",
      demo: "https://stylesync-api-vytq.onrender.com"
    },
    {
      id: "school-management-api",
      name: "School Management API",
      emoji: "🎓",
      type: "Back-end",
      tagColor: "#f89820",
      subtitle: "Student & Profile Management REST API",
      stack: [
        { label: "Python", color: "#3776AB" },
        { label: "FastAPI", color: "#009688" },
        { label: "PostgreSQL", color: "#336791" },
        { label: "SQLAlchemy", color: "#D71F00" }
      ],
      about: "A RESTful API built with FastAPI and PostgreSQL for managing students and their profiles. Demonstrates a robust architecture with ORM-based data handling and a One-to-One relationship between tables.",
      features: [
        "<strong>One-to-One Relationship:</strong> Each Student entity is linked to a single Profile (age and address) via SQLAlchemy ORM.",
        "<strong>Optimized Queries:</strong> Profile data loaded efficiently using joinedload to avoid N+1 query issues.",
        "<strong>Data Validation:</strong> Request/response schemas validated with Pydantic.",
        "<strong>Auto-generated Docs:</strong> Interactive API documentation via Swagger UI and ReDoc."
      ],
      challenge: "Designing the One-to-One relationship between Student and Profile while keeping queries performant required careful use of SQLAlchemy's joinedload strategy — avoiding extra round trips to the database while keeping the ORM layer clean and readable.",
      github: "https://github.com/Isaac-Soares/school-management-api",
      demo: null
    },
    {
      id: "sabor-express",
      name: "Sabor Express — API & Data Pipeline",
      emoji: "🍔",
      type: "Back-end",
      tagColor: "#e63946",
      subtitle: "ETL Pipeline + FastAPI Data Delivery",
      stack: [
        { label: "Python", color: "#3776AB" },
        { label: "FastAPI", color: "#009688" },
        { label: "Uvicorn", color: "#2E8B57" },
        { label: "REST", color: "#6c757d" }
      ],
      about: "A backend application split into two main fronts: a data extraction and processing pipeline (ETL) and a RESTful API built with FastAPI to serve the processed data.",
      features: [
        "<strong>ETL Pipeline:</strong> Fetches data from an external HTTP endpoint, converts JSON into native Python structures and processes it into categorized files per restaurant.",
        "<strong>Dynamic Filtering:</strong> The /api/restaurantes/ endpoint supports query parameters for searching restaurants and specific menus.",
        "<strong>Interactive Docs:</strong> Auto-generated Swagger UI for testing and exploring endpoints."
      ],
      challenge: "The main challenge was decoupling the data extraction step (ETL) from the API layer, so the pipeline could run independently and generate structured JSON files that the API simply serves — keeping ingestion and delivery concerns separate.",
      github: "https://github.com/Isaac-Soares/fastapi-sabor-express",
      demo: null
    }
  ]
};

const PT_TEXT = {
  location: "Brasil 🇧🇷",
  university: "CEUB (Ciência da Computação)",
  bio: "Olá! Sou estudante de Ciência da Computação no CEUB, apaixonado por engenharia de software e tecnologia. Meu objetivo é me tornar um Desenvolvedor Full Stack de alta performance. Gosto de resolver problemas lógicos complexos e de construir aplicações do zero, cuidando tanto de uma arquitetura back-end eficiente quanto de uma experiência front-end intuitiva.",
  soft: [
    "Edição de vídeo avançada e criação de conteúdo (YouTube)",
    "Aprendizado ágil e raciocínio forte para resolver problemas",
    "Gestão de tempo e organização de projetos",
    "Idiomas: português nativo, inglês e espanhol avançados"
  ],
  projects: {
    "chateau-noir": {
      subtitle: "Aplicação web front-end de alta performance",
      about: "Site institucional desenvolvido com foco em responsividade, componentes Bootstrap e interações em JavaScript, representando um restaurante francês fictício chamado Château Noir.",
      features: [
        "<strong>Cardápio dinâmico:</strong> sistema interativo com carrinho de compras integrado em JavaScript.",
        "<strong>Modal de realidade aumentada:</strong> QR Code interativo com recursos extras e engajamento no celular."
      ],
      challenge: "Um dos maiores desafios foi controlar o estado do carrinho entre as seções do cardápio sem usar framework. Resolvi com uma lógica de estado centralizada em JavaScript e manipulação de DOM otimizada, para a interface atualizar na hora e sem travar."
    },
    "stylesync-api": {
      subtitle: "API RESTful com Flask, MongoDB e autenticação JWT",
      about: "API RESTful construída com Flask e MongoDB, com foco em organização, modularidade, segurança e escalabilidade. Usa o padrão Application Factory, autenticação via JWT e testes automatizados.",
      features: [
        "<strong>Padrão Application Factory:</strong> estrutura modular com create_app(), permitindo vários ambientes e testes mais fáceis.",
        "<strong>Autenticação JWT:</strong> decorator @token_required próprio protegendo as rotas privadas, tratando tokens expirados, inválidos e malformados.",
        "<strong>CSV em memória:</strong> importa e processa arquivos CSV direto na memória, evitando leitura e escrita desnecessárias em disco.",
        "<strong>Testes automatizados:</strong> suíte em Pytest cobrindo funções utilitárias e regras de negócio."
      ],
      challenge: "A decisão central de arquitetura foi organizar a API no padrão Application Factory, deixando o código modular e testável. Junto com variáveis de ambiente para as configurações sensíveis (python-dotenv), o projeto ficou escalável e seguro para publicar sem expor credenciais."
    },
    "school-management-api": {
      subtitle: "API REST de gestão de alunos e perfis",
      about: "API RESTful construída com FastAPI e PostgreSQL para gerenciar alunos e seus perfis. Mostra uma arquitetura robusta, com dados tratados via ORM e relacionamento um-para-um entre as tabelas.",
      features: [
        "<strong>Relacionamento um-para-um:</strong> cada Aluno tem um único Perfil (idade e endereço), ligado pelo ORM do SQLAlchemy.",
        "<strong>Consultas otimizadas:</strong> os perfis são carregados com joinedload, evitando o problema de N+1 consultas.",
        "<strong>Validação de dados:</strong> schemas de requisição e resposta validados com Pydantic.",
        "<strong>Documentação automática:</strong> documentação interativa da API com Swagger UI e ReDoc."
      ],
      challenge: "Modelar o relacionamento um-para-um entre Aluno e Perfil mantendo as consultas rápidas exigiu usar com cuidado o joinedload do SQLAlchemy: menos idas ao banco, com a camada de ORM limpa e legível."
    },
    "sabor-express": {
      name: "Sabor Express — API e pipeline de dados",
      subtitle: "Pipeline ETL + entrega de dados com FastAPI",
      about: "Aplicação back-end dividida em duas frentes: um pipeline de extração e processamento de dados (ETL) e uma API RESTful em FastAPI que serve os dados processados.",
      features: [
        "<strong>Pipeline ETL:</strong> busca dados de um endpoint HTTP externo, converte o JSON em estruturas Python e gera arquivos separados por restaurante.",
        "<strong>Filtros dinâmicos:</strong> o endpoint /api/restaurantes/ aceita parâmetros para buscar restaurantes e cardápios específicos.",
        "<strong>Documentação interativa:</strong> Swagger UI gerado automaticamente para testar e explorar os endpoints."
      ],
      challenge: "O principal desafio foi separar a etapa de extração (ETL) da camada da API, para o pipeline rodar de forma independente e gerar arquivos JSON estruturados que a API só entrega — ingestão e entrega com responsabilidades separadas."
    }
  }
};

const PT = {
  ...EN,
  location: PT_TEXT.location,
  university: PT_TEXT.university,
  bio: PT_TEXT.bio,
  skills: { ...EN.skills, soft: PT_TEXT.soft },
  projects: EN.projects.map((p) => ({ ...p, ...PT_TEXT.projects[p.id] })),
};

// `portfolioData.bio` sempre devolve o texto no idioma atual (a troca de idioma não exige recarregar).
export const portfolioData = new Proxy(EN, {
  get: (_target, key) => (lang() === 'pt' ? PT : EN)[key],
});