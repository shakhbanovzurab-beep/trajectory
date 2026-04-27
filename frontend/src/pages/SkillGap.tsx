import { useEffect, useState } from 'react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Progress } from '@/src/components/ui/progress'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { CheckCircle2, XCircle, AlertTriangle, TrendingUp, Target, FileText } from 'lucide-react'

const T = {
  ru: {
    title: 'Анализ навыков',
    subtitle: 'Сравнение ваших навыков с требованиями рынка',
    score: 'Соответствие рынку',
    matching: 'Ваши востребованные навыки',
    missing: 'Навыки для изучения',
    niche: 'Нишевые навыки',
    demand: 'Спрос',
    avgSalary: 'Ср. зарплата',
    vacancies: 'вакансий',
    direction: 'Направление',
    noResume: 'Загрузите резюме в профиле, чтобы получить персональный анализ навыков',
    yourSkills: 'Ваших навыков',
    analyzed: 'Проанализировано',
    resumeQuality: 'Качество профиля',
    resumeTips: 'Рекомендации',
  },
  en: {
    title: 'Skill Gap Analysis',
    subtitle: 'Compare your skills with market demands',
    score: 'Market Fit',
    matching: 'Your In-Demand Skills',
    missing: 'Skills to Learn',
    niche: 'Niche Skills',
    demand: 'Demand',
    avgSalary: 'Avg Salary',
    vacancies: 'vacancies',
    direction: 'Direction',
    noResume: 'Upload your resume in Profile to get personalized skill analysis',
    yourSkills: 'Your skills',
    analyzed: 'Analyzed',
    resumeQuality: 'Profile Quality',
    resumeTips: 'Tips',
  },
}

interface SkillEntry {
  skill: string
  demandCount: number
  demandPercent: number
  avgSalary?: number
}

interface ResumeQuality {
  score: number
  checks: Record<string, boolean>
  tips: string[]
}

interface SkillGapData {
  score: number
  totalVacancies: number
  direction: string | null
  userSkillsCount: number
  matchingSkills: SkillEntry[]
  missingSkills: SkillEntry[]
  nicheSkills: SkillEntry[]
  resumeQuality?: ResumeQuality
}

export default function SkillGap() {
  const { language } = useAppStore()
  const t = T[language]
  const [data, setData] = useState<SkillGapData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.getSkillGap().then(setData).catch(console.error).finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
        <Skeleton className="h-[400px]" />
      </div>
    )
  }

  if (!data || data.userSkillsCount === 0) {
    return (
      <div className="p-6">
        <h1 className="text-2xl font-bold mb-2">{t.title}</h1>
        <Card>
          <CardContent className="p-8 text-center text-muted-foreground">
            <AlertTriangle className="w-12 h-12 mx-auto mb-4 text-yellow-500" />
            <p className="text-lg">{t.noResume}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  const scoreColor = data.score >= 70 ? 'text-green-500' : data.score >= 40 ? 'text-yellow-500' : 'text-red-500'

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="text-muted-foreground">{t.subtitle}</p>
      </div>

      {/* Score + stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-6 text-center">
            <Target className="w-8 h-8 mx-auto mb-2 text-primary" />
            <p className="text-sm text-muted-foreground mb-1">{t.score}</p>
            <p className={`text-4xl font-bold ${scoreColor}`}>{data.score}%</p>
            <Progress value={data.score} className="mt-3" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-green-500" />
            <p className="text-sm text-muted-foreground mb-1">{t.yourSkills}</p>
            <p className="text-4xl font-bold">{data.userSkillsCount}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {data.matchingSkills.length} {t.demand.toLowerCase()}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-6 text-center">
            <TrendingUp className="w-8 h-8 mx-auto mb-2 text-blue-500" />
            <p className="text-sm text-muted-foreground mb-1">{t.analyzed}</p>
            <p className="text-4xl font-bold">{data.totalVacancies.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground mt-1">{t.vacancies}</p>
          </CardContent>
        </Card>
      </div>

      {/* Resume quality */}
      {data.resumeQuality && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-5 h-5 text-primary" />
              {t.resumeQuality}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <p className={`text-3xl font-bold ${data.resumeQuality.score >= 80 ? 'text-green-500' : data.resumeQuality.score >= 50 ? 'text-yellow-500' : 'text-red-500'}`}>
                {data.resumeQuality.score}%
              </p>
              <Progress value={data.resumeQuality.score} className="flex-1 h-3" />
            </div>
            {data.resumeQuality.tips.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-medium text-muted-foreground">{t.resumeTips}:</p>
                {data.resumeQuality.tips.map((tip) => (
                  <div key={tip} className="flex items-start gap-2 text-sm">
                    <AlertTriangle className="w-4 h-4 text-yellow-500 mt-0.5 shrink-0" />
                    <span>{tip}</span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Matching skills */}
      {data.matchingSkills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-500" />
              {t.matching}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.matchingSkills.map((s) => (
                <div key={s.skill} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    <Badge variant="secondary" className="font-mono">{s.skill}</Badge>
                    <div className="flex-1">
                      <Progress value={s.demandPercent} className="h-2" />
                    </div>
                    <span className="text-sm text-muted-foreground w-16 text-right">{s.demandPercent}%</span>
                  </div>
                  {s.avgSalary ? (
                    <span className="text-sm font-medium ml-4 w-28 text-right">
                      {s.avgSalary.toLocaleString()} ₽
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Missing skills */}
      {data.missingSkills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <XCircle className="w-5 h-5 text-red-500" />
              {t.missing}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {data.missingSkills.map((s) => (
                <div key={s.skill} className="flex items-center justify-between">
                  <div className="flex items-center gap-3 flex-1">
                    <Badge variant="outline" className="font-mono">{s.skill}</Badge>
                    <div className="flex-1">
                      <Progress value={s.demandPercent} className="h-2" />
                    </div>
                    <span className="text-sm text-muted-foreground w-16 text-right">{s.demandPercent}%</span>
                  </div>
                  {s.avgSalary ? (
                    <span className="text-sm font-medium ml-4 w-28 text-right">
                      {s.avgSalary.toLocaleString()} ₽
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Niche skills */}
      {data.nicheSkills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-yellow-500" />
              {t.niche}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {data.nicheSkills.map((s) => (
                <Badge key={s.skill} variant="outline" className="font-mono">
                  {s.skill} ({s.demandCount})
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
