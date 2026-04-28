import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { Button } from '@/src/components/ui/button'
import { ArrowRight, Briefcase, TrendingUp, Sparkles, BarChart3 } from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────────────────────

interface DirFaq { q: string; a: string }

interface DirConfig {
  name: string
  apiValue: string
  metaTitle: string
  metaDesc: string
  h1: string
  intro: string
  about: string
  faqs: DirFaq[]
}

// ── Direction config ──────────────────────────────────────────────────────────

const DIRS: Record<string, DirConfig> = {
  'data-scientist': {
    name: 'Data Scientist',
    apiValue: 'Data Scientist',
    metaTitle: 'Вакансии Data Scientist в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии Data Scientist: зарплаты 80–350K ₽, требования, топ компании. 6000+ вакансий с hh.ru и зарубежных компаний. Обновление каждые 6 часов.',
    h1: 'Вакансии Data Scientist',
    intro: 'Data Scientist — одна из самых востребованных профессий в России. Специалисты по данным строят ML-модели, анализируют данные и создают продукты на основе ИИ.',
    about: 'Data Scientist занимается исследованием данных, построением предсказательных моделей и генерацией бизнес-инсайтов. Специалист работает на стыке статистики, программирования и экспертизы предметной области. Ключевые инструменты: Python, SQL, scikit-learn, PyTorch/TensorFlow, Pandas, Spark. Data Scientist востребован в банках, e-commerce, технологических компаниях и стартапах.',
    faqs: [
      { q: 'Сколько зарабатывает Data Scientist в России в 2026?', a: 'Средняя зарплата Data Scientist в России — 180–250K ₽/мес. В Москве опытный специалист получает до 350K ₽. Начинающие без опыта — 80–120K ₽.' },
      { q: 'Какие навыки нужны Data Scientist?', a: 'Ключевые навыки: Python, SQL, машинное обучение (scikit-learn, PyTorch, TensorFlow), статистика и теория вероятностей, работа с данными (Pandas, Spark), визуализация (Matplotlib, Seaborn, Tableau).' },
      { q: 'Как стать Data Scientist с нуля?', a: 'Путь: Python + SQL → математика и статистика → ML-алгоритмы через sklearn → проекты на Kaggle → портфолио на GitHub → позиция Data Analyst или Junior DS. Процесс обычно занимает 12–18 месяцев при систематических занятиях.' },
      { q: 'Где найти вакансии Data Scientist?', a: 'Основные источники: hh.ru, Habr Career, LinkedIn, Telegram-каналы (DataJobs, ML Jobs Russia). Trajectory агрегирует вакансии с hh.ru и зарубежных платформ с автоматическим обновлением каждые 6 часов.' },
    ],
  },
  'ml-engineer': {
    name: 'ML Engineer',
    apiValue: 'ML Engineer',
    metaTitle: 'Вакансии ML Engineer в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии ML Engineer: зарплаты, требования, топ работодатели. Фильтр по опыту, городу, зарплате. Обновляется каждые 6 часов.',
    h1: 'Вакансии ML Engineer',
    intro: 'ML Engineer разрабатывает и деплоит системы машинного обучения в продакшн. Фокус — инженерная сторона: масштабирование, оптимизация и интеграция ML-моделей.',
    about: 'ML Engineer — это гибрид Software Engineer и Data Scientist. В отличие от Data Scientist, ML Engineer отвечает за жизненный цикл модели в продакшне: разработку, тестирование, деплой и мониторинг. Ключевые технологии: Python, PyTorch/TensorFlow, Docker, Kubernetes, MLflow, REST API, облачные платформы (AWS, GCP, Yandex Cloud). Профессия активно развивается с ростом LLM и generative AI.',
    faqs: [
      { q: 'Чем ML Engineer отличается от Data Scientist?', a: 'ML Engineer фокусируется на разработке и деплое ML-систем в продакшн (MLOps, CI/CD, API), тогда как Data Scientist — на исследовании данных и построении моделей. ML Engineer ближе к Software Engineer с глубокими знаниями ML.' },
      { q: 'Какие навыки нужны ML Engineer?', a: 'Python (PyTorch/TensorFlow), Docker и Kubernetes, MLflow/Airflow, REST API разработка, облачные сервисы (AWS/GCP/Yandex Cloud), понимание алгоритмов ML, основы DevOps и CI/CD.' },
      { q: 'Сколько зарабатывает ML Engineer в России?', a: 'Средняя зарплата ML Engineer в России — 200–280K ₽. Опытные специалисты в Москве — 300–450K ₽. Специалисты с LLM/GenAI могут зарабатывать ещё больше.' },
      { q: 'Как найти работу ML Engineer без опыта?', a: 'Начните с Junior ML Engineer или Data Scientist. Создайте проекты на GitHub с деплоем моделей через FastAPI и Docker. Участвуйте в хакатонах, соревнованиях Kaggle, вносите вклад в open source.' },
    ],
  },
  'data-analyst': {
    name: 'Data Analyst',
    apiValue: 'Data Analyst',
    metaTitle: 'Вакансии Data Analyst в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии Data Analyst: зарплаты, навыки SQL, Python, Power BI. Фильтрация по городу, опыту, зарплате. 6000+ вакансий Data Science.',
    h1: 'Вакансии Data Analyst',
    intro: 'Data Analyst анализирует данные для поддержки бизнес-решений. Специалист работает с SQL, строит дашборды в BI-инструментах и находит закономерности в данных компании.',
    about: 'Data Analyst — одна из наиболее востребованных входных точек в Data Science. Специалист собирает и анализирует данные, строит отчёты и дашборды (Tableau, Power BI, Superset), проводит A/B-тесты и готовит рекомендации для бизнеса. Ключевые навыки: SQL, Excel, Python (pandas, matplotlib), BI-инструменты, базовая статистика. Аналитики востребованы в банках, e-commerce, telecom и технологических компаниях.',
    faqs: [
      { q: 'Что делает Data Analyst?', a: 'Data Analyst собирает и анализирует данные, строит отчёты и дашборды в Power BI / Tableau / Superset, проводит A/B-тесты, находит бизнес-инсайты и готовит рекомендации для продуктовых команд.' },
      { q: 'Какие навыки нужны Data Analyst?', a: 'SQL (обязательно), Excel/Google Sheets, Python (pandas, matplotlib), BI-инструменты (Power BI, Tableau, Superset), базовая статистика, работа с PostgreSQL/ClickHouse.' },
      { q: 'Сколько зарабатывает Data Analyst в России?', a: 'Начинающий Data Analyst в России — 60–100K ₽/мес, опытный — 120–200K ₽. В крупных банках и e-commerce — до 250K ₽.' },
      { q: 'Как перейти в Data Analyst из другой сферы?', a: 'Изучите SQL и Excel → освойте Python (pandas) → один BI-инструмент → учебные проекты → Junior-позиции. Обычно переход занимает 6–12 месяцев.' },
    ],
  },
  'data-engineer': {
    name: 'Data Engineer',
    apiValue: 'Data Engineer',
    metaTitle: 'Вакансии Data Engineer в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии Data Engineer: зарплаты, навыки Spark, Kafka, Airflow. Инженеры данных — фильтр по городу, опыту, зарплате.',
    h1: 'Вакансии Data Engineer',
    intro: 'Data Engineer проектирует и поддерживает инфраструктуру данных: пайплайны, хранилища, ETL-процессы. Без Data Engineer аналитики и Data Scientist не имеют доступа к качественным данным.',
    about: 'Data Engineer создаёт надёжную инфраструктуру для хранения и обработки данных. Специалист разрабатывает ETL/ELT-пайплайны, проектирует Data Warehouse, настраивает потоковую обработку и обеспечивает качество данных. Ключевые технологии: Python/Scala, Apache Spark, Kafka, Airflow, PostgreSQL, ClickHouse, облачные хранилища (S3, GCS). Профессия высоко востребована в компаниях с большими объёмами данных.',
    faqs: [
      { q: 'Чем занимается Data Engineer?', a: 'Data Engineer создаёт пайплайны данных (ETL/ELT), проектирует DWH, настраивает потоковую обработку (Kafka, Spark Streaming), обеспечивает качество и доступность данных для аналитиков и Data Scientists.' },
      { q: 'Какие навыки нужны Data Engineer?', a: 'Python/Scala, Apache Spark, Kafka, Airflow, PostgreSQL, ClickHouse, облачные хранилища (S3, GCS), SQL, Docker, базовые DevOps навыки.' },
      { q: 'Сколько зарабатывает Data Engineer в России?', a: 'Средняя зарплата Data Engineer в России — 180–260K ₽. Опытные инженеры с Spark/Kafka в крупных компаниях получают 300–400K ₽.' },
      { q: 'Как стать Data Engineer?', a: 'Изучите SQL и Python → основы ETL и Airflow → Apache Spark → облачные хранилища → Kafka для потоковой обработки. Хороший путь — переход из бэкенд-разработки или DBA.' },
    ],
  },
  'mlops': {
    name: 'MLOps Engineer',
    apiValue: 'MLOps',
    metaTitle: 'Вакансии MLOps Engineer в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии MLOps: Kubernetes, MLflow, CI/CD для ML-моделей. Зарплаты и требования к MLOps инженерам в России.',
    h1: 'Вакансии MLOps Engineer',
    intro: 'MLOps Engineer обеспечивает жизненный цикл ML-моделей в продакшне: от обучения до мониторинга. Специальность сочетает DevOps, ML и программную инженерию.',
    about: 'MLOps (Machine Learning Operations) — набор практик для надёжного деплоя и поддержки ML-моделей в продакшне. MLOps Engineer автоматизирует ML-пайплайны, настраивает CI/CD, мониторинг дрейфа данных и производительности моделей. Ключевые технологии: Kubernetes, Docker, MLflow/Kubeflow, Airflow, Python, CI/CD (GitLab CI, GitHub Actions), облачные платформы, мониторинг (Prometheus, Grafana).',
    faqs: [
      { q: 'Что такое MLOps и чем занимается MLOps Engineer?', a: 'MLOps Engineer автоматизирует процессы обучения, деплоя, мониторинга и переобучения ML-моделей. Настраивает CI/CD для ML-систем, feature store, мониторинг дрейфа данных и A/B-тестирование моделей.' },
      { q: 'Какие навыки нужны MLOps Engineer?', a: 'Kubernetes, Docker, MLflow/Kubeflow, Airflow, Python, CI/CD (GitLab/GitHub Actions), облачные платформы (AWS SageMaker, Yandex DataSphere), мониторинг (Prometheus, Grafana).' },
      { q: 'Сколько зарабатывает MLOps Engineer?', a: 'MLOps — высокооплачиваемая специальность. Средняя зарплата в России: 220–320K ₽. Топ-специалисты в Москве получают 400K+ ₽.' },
      { q: 'Как перейти в MLOps?', a: 'MLOps подходит DevOps-инженерам с интересом к ML и ML Engineers, желающим развиваться в инфраструктуру. Изучите MLflow, Kubernetes и основы CI/CD для ML-систем.' },
    ],
  },
  'nlp-engineer': {
    name: 'NLP / LLM Engineer',
    apiValue: 'NLP',
    metaTitle: 'Вакансии NLP Engineer и LLM Engineer в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии NLP Engineer: LLM, BERT, RAG, fine-tuning. Зарплаты и требования к специалистам по NLP и LLM инженерии в России.',
    h1: 'Вакансии NLP / LLM Engineer',
    intro: 'NLP Engineer специализируется на обработке естественного языка. С ростом LLM-технологий спрос на NLP-специалистов резко вырос — компании активно ищут экспертов в RAG, fine-tuning и LLM-интеграции.',
    about: 'NLP/LLM Engineer разрабатывает системы для обработки текста и работы с языковыми моделями: чат-боты, поиск, суммаризация, классификация, RAG-пайплайны. Работает с BERT, GPT, LLaMA, Mistral и другими языковыми моделями. Ключевые технологии: Python, Hugging Face Transformers, PyTorch, LangChain/LlamaIndex, векторные БД (Pinecone, Chroma, Weaviate), fine-tuning LLM, OpenAI/Anthropic API.',
    faqs: [
      { q: 'Чем занимается NLP/LLM Engineer?', a: 'Разрабатывает системы обработки текста: чат-боты, RAG-пайплайны, классификацию, суммаризацию. Работает с LLM (GPT, LLaMA, Mistral), настраивает fine-tuning, интегрирует LLM в продукты.' },
      { q: 'Какие навыки нужны NLP/LLM Engineer?', a: 'Python, Hugging Face Transformers, PyTorch, RAG (Retrieval-Augmented Generation), векторные БД (Chroma, Pinecone), fine-tuning LLM, LangChain/LlamaIndex, промпт-инжиниринг.' },
      { q: 'Сколько зарабатывает NLP/LLM Engineer в России?', a: 'NLP/LLM Engineer — одна из самых высокооплачиваемых специализаций. Средняя зарплата: 200–320K ₽. Специалисты с LLM и RAG-опытом — от 350K ₽.' },
      { q: 'Как стать NLP/LLM Engineer?', a: 'Python и PyTorch → Hugging Face Transformers → BERT для классификации текста → RAG-пайплайны → работа с LLM API → fine-tuning и деплой LLM. Активное участие в сообществах Hugging Face ускоряет развитие.' },
    ],
  },
  'computer-vision': {
    name: 'Computer Vision Engineer',
    apiValue: 'Computer Vision',
    metaTitle: 'Вакансии Computer Vision Engineer в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии Computer Vision: детекция объектов, YOLO, OpenCV, PyTorch. Зарплаты и требования к CV-инженерам в России.',
    h1: 'Вакансии Computer Vision Engineer',
    intro: 'Computer Vision Engineer разрабатывает системы машинного зрения: распознавание объектов, медицинская диагностика, автопилоты, промышленный контроль качества.',
    about: 'CV Engineer создаёт системы обработки изображений и видео для промышленности, медицины, ритейла и безопасности. Ключевые задачи: детекция и трекинг объектов, сегментация, OCR, 3D-реконструкция. Технологии: Python, PyTorch/TensorFlow, OpenCV, YOLO/Detectron2, CUDA, Docker. Профессия востребована в компаниях, работающих с системами видеонаблюдения, беспилотниками и медицинской диагностикой.',
    faqs: [
      { q: 'Чем занимается Computer Vision Engineer?', a: 'Разрабатывает системы распознавания изображений и видео: детекция объектов (YOLO, Detectron2), сегментация, трекинг, OCR, классификация изображений, 3D-реконструкция.' },
      { q: 'Какие навыки нужны Computer Vision Engineer?', a: 'Python, PyTorch/TensorFlow, OpenCV, YOLO/Detectron2, линейная алгебра, работа с GPU (CUDA), Docker, основы деплоя моделей (FastAPI, TensorRT).' },
      { q: 'Сколько зарабатывает Computer Vision Engineer в России?', a: 'Средняя зарплата CV Engineer в России — 190–270K ₽. В компаниях с продуктами в сфере безопасности или медицины — до 350K ₽.' },
      { q: 'Где применяется Computer Vision в России?', a: 'Промышленный контроль качества, системы видеонаблюдения и безопасности, медицинская диагностика, беспилотные автомобили, ритейл (автоматические кассы), дополненная реальность.' },
    ],
  },
  'bi-analyst': {
    name: 'BI Analyst',
    apiValue: 'BI Analyst',
    metaTitle: 'Вакансии BI Analyst в России 2026 | Trajectory',
    metaDesc: 'Актуальные вакансии BI Analyst: Power BI, Tableau, Superset, SQL. Зарплаты и требования к специалистам по бизнес-аналитике.',
    h1: 'Вакансии BI Analyst',
    intro: 'BI Analyst (Business Intelligence Analyst) превращает сырые данные в понятные дашборды и отчёты для принятия бизнес-решений. Специалист работает в тесном контакте с бизнесом.',
    about: 'BI Analyst отвечает за разработку и поддержку систем бизнес-аналитики. Специалист строит дашборды в Power BI, Tableau или Superset, пишет сложные SQL-запросы к хранилищам данных, автоматизирует отчётность и помогает бизнесу интерпретировать данные. Ключевые навыки: SQL, Power BI / Tableau / Superset, Python (pandas), Excel, ClickHouse/Redshift/BigQuery, основы статистики.',
    faqs: [
      { q: 'Чем занимается BI Analyst?', a: 'BI Analyst разрабатывает дашборды и отчёты в Power BI/Tableau/Superset, пишет SQL-запросы, создаёт витрины данных, автоматизирует отчётность и помогает бизнес-командам принимать решения на основе данных.' },
      { q: 'Какие инструменты использует BI Analyst?', a: 'Power BI, Tableau, Superset, Apache Superset, SQL (PostgreSQL, ClickHouse, BigQuery), Excel, Python (pandas), ETL-инструменты (dbt, Airbyte), GitLab для версионирования отчётов.' },
      { q: 'Сколько зарабатывает BI Analyst в России?', a: 'Начинающий BI Analyst — 70–110K ₽/мес. Опытный специалист с знанием ClickHouse и dbt — 150–220K ₽. В крупных банках и корпорациях — до 280K ₽.' },
      { q: 'Чем BI Analyst отличается от Data Analyst?', a: 'BI Analyst фокусируется на создании инфраструктуры отчётности (ETL, DWH, BI-инструменты), тогда как Data Analyst больше занимается анализом данных, A/B-тестами и поиском инсайтов.' },
    ],
  },
}

// ── JSON-LD injector ──────────────────────────────────────────────────────────

function useDirJsonLd(config: DirConfig, slug: string) {
  useEffect(() => {
    const id = `dir-ld-${slug}`
    let s = document.getElementById(id) as HTMLScriptElement | null
    if (!s) {
      s = document.createElement('script')
      s.id = id
      s.type = 'application/ld+json'
      document.head.appendChild(s)
    }
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: config.faqs.map(f => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    })
    return () => { document.getElementById(id)?.remove() }
  }, [config, slug])
}

// ── Nav ───────────────────────────────────────────────────────────────────────

function DirNav({ token }: { token: string | null }) {
  return (
    <nav className="border-b bg-background/90 backdrop-blur-sm sticky top-0 z-40">
      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
        <Link to="/" className="font-bold text-lg tracking-tight">Trajectory</Link>
        <div className="flex items-center gap-2">
          <Link to="/direction/data-scientist" className="text-sm text-muted-foreground hover:text-foreground hidden md:block">Вакансии</Link>
          <Link to={token ? '/vacancies' : '/login'}>
            <Button size="sm">{token ? 'Открыть платформу' : 'Начать бесплатно'}</Button>
          </Link>
        </div>
      </div>
    </nav>
  )
}

// ── KPI card ──────────────────────────────────────────────────────────────────

function DirKpiCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-5 flex items-start gap-4">
      <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-2xl font-bold tracking-tight truncate">{value}</p>
        <p className="text-sm text-muted-foreground mt-0.5">{label}</p>
      </div>
    </div>
  )
}

// ── Skill bar ─────────────────────────────────────────────────────────────────

function DirSkillBar({ name, count, max }: { name: string; count: number; max: number }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="text-sm text-muted-foreground w-40 truncate text-right shrink-0">{name}</span>
      <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
        <div className="bg-blue-500 h-2 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs font-medium w-8 text-right tabular-nums">{count}</span>
    </div>
  )
}

// ── FAQ item ──────────────────────────────────────────────────────────────────

function DirFaqItem({ faq }: { faq: DirFaq }) {
  return (
    <div className="py-4 border-b last:border-0">
      <h3 className="font-semibold text-base mb-1.5">{faq.q}</h3>
      <p className="text-muted-foreground text-sm leading-relaxed">{faq.a}</p>
    </div>
  )
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

const KPI_SKELETON_IDS = ['ks-0', 'ks-1', 'ks-2', 'ks-3']

function DirKpiSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {KPI_SKELETON_IDS.map(id => (
        <div key={id} className="rounded-xl border bg-card p-5 h-24 animate-pulse bg-muted/50" />
      ))}
    </div>
  )
}

// ── Not found ─────────────────────────────────────────────────────────────────

function DirNotFound() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-8 text-center">
      <BarChart3 size={48} className="text-muted-foreground" />
      <h1 className="text-2xl font-bold">Направление не найдено</h1>
      <p className="text-muted-foreground">Проверьте ссылку или выберите направление ниже</p>
      <div className="flex flex-wrap gap-2 justify-center mt-2">
        {Object.keys(DIRS).map(s => (
          <Link key={s} to={`/direction/${s}`}>
            <Button variant="outline" size="sm">{DIRS[s].name}</Button>
          </Link>
        ))}
      </div>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function DirectionPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const { token } = useAppStore()
  const config = DIRS[slug]

  useSeoMeta({
    title: config?.metaTitle ?? 'Вакансии Data Science | Trajectory',
    description: config?.metaDesc,
    canonical: `https://trajectory.tech/direction/${slug}`,
  })

  useDirJsonLd(config ?? DIRS['data-scientist'], slug)

  const { data: stats, isLoading } = useQuery({
    queryKey: ['dir-stats', config?.apiValue],
    queryFn: () => api.getStats(config?.apiValue),
    enabled: !!config,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  if (!config) return <DirNotFound />

  const fmt = (n: number) => n > 0 ? `${Math.round(n / 1000)}K ₽` : '—'
  const top10 = (stats?.topSkills ?? []).slice(0, 10)
  const maxCount = top10[0]?.count ?? 1
  const vacHref = `/vacancies?direction=${encodeURIComponent(config.apiValue)}`

  return (
    <div className="min-h-screen bg-background text-foreground">
      <DirNav token={token} />

      {/* Hero */}
      <section className="max-w-5xl mx-auto px-4 pt-16 pb-12">
        <p className="text-sm font-medium text-blue-500 flex items-center gap-1.5 mb-4">
          <BarChart3 size={14} /> Аналитика рынка · Trajectory
        </p>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">{config.h1}</h1>
        <p className="text-xl text-muted-foreground max-w-2xl leading-relaxed">{config.intro}</p>
        <div className="flex flex-wrap gap-3 mt-8">
          <Link to={token ? vacHref : '/login'}>
            <Button size="lg" className="gap-2">
              {token ? 'Открыть вакансии' : 'Найти вакансии'} <ArrowRight size={16} />
            </Button>
          </Link>
          <Link to="/"><Button size="lg" variant="outline">О платформе</Button></Link>
        </div>
      </section>

      {/* KPI */}
      <section className="max-w-5xl mx-auto px-4 pb-12">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest mb-4">
          Данные рынка · обновление каждые 6 часов
        </p>
        {isLoading ? <DirKpiSkeleton /> : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <DirKpiCard label="Вакансий" value={(stats?.totalVacancies ?? 0).toLocaleString('ru')} icon={<Briefcase size={20} />} />
            <DirKpiCard label="Средняя зарплата" value={fmt(stats?.avgSalary ?? 0)} icon={<TrendingUp size={20} />} />
            <DirKpiCard label="Топ навык" value={stats?.mostDemandedSkill ?? '—'} icon={<Sparkles size={20} />} />
            <DirKpiCard label="Новых за неделю" value={`+${stats?.newThisWeek ?? 0}`} icon={<BarChart3 size={20} />} />
          </div>
        )}
      </section>

      {/* About + Skills */}
      <section className="max-w-5xl mx-auto px-4 pb-12 grid md:grid-cols-2 gap-10">
        <div>
          <h2 className="text-2xl font-bold mb-4">О направлении</h2>
          <p className="text-muted-foreground leading-relaxed text-sm">{config.about}</p>
          <Link to={token ? vacHref : '/login'} className="inline-flex items-center gap-1.5 mt-5 text-blue-500 text-sm font-medium hover:underline">
            Все вакансии {config.name} <ArrowRight size={14} />
          </Link>
        </div>
        {top10.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-4">Востребованные навыки</h2>
            <div>
              {top10.map(s => (
                <DirSkillBar key={s.name} name={s.name} count={s.count} max={maxCount} />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* FAQ */}
      <section className="max-w-5xl mx-auto px-4 pb-12">
        <h2 className="text-2xl font-bold mb-5">Частые вопросы</h2>
        <div className="rounded-xl border bg-card px-6">
          {config.faqs.map(f => <DirFaqItem key={f.q} faq={f} />)}
        </div>
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-4 pb-16">
        <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-10 text-center">
          <h2 className="text-3xl font-bold text-white mb-3">
            Готовы найти работу {config.name}?
          </h2>
          <p className="text-blue-100 mb-6 max-w-lg mx-auto text-sm">
            Trajectory — бесплатная платформа аналитики рынка Data Science. 6000+ вакансий, AI-рекомендации, аналитика зарплат.
          </p>
          <Link to={token ? vacHref : '/login'}>
            <Button size="lg" variant="secondary" className="gap-2 font-semibold text-blue-700">
              {token ? `Открыть вакансии ${config.name}` : 'Начать бесплатно — это бесплатно'} <ArrowRight size={16} />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        <Link to="/" className="font-semibold text-foreground mr-2">Trajectory</Link>
        — Аналитика рынка Data Science ·{' '}
        <Link to="/vacancies" className="hover:underline">Вакансии</Link> ·{' '}
        <Link to="/analytics" className="hover:underline">Аналитика</Link> ·{' '}
        <Link to="/login" className="hover:underline">Регистрация</Link>
      </footer>
    </div>
  )
}
