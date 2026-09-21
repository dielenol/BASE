import {
  AlertTriangle,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import Image from "next/image";

import { CreditCardDialog } from "@/components/ledger-credit-card-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CREDIT_CARD_CATALOG, findRegisteredCatalogCard, summarizeRegisteredCards, type CreditCardCatalogId } from "@/modules/ledger/credit-card-catalog";
import { formatCurrency, type CreditCard } from "@/modules/ledger/domain";

type CardBenefit = {
  annualFee: string;
  benefits: string[];
  caution: string;
  headline: string;
  image: {
    alt: string;
    height: number;
    src: string;
    width: number;
  };
  name: string;
  performance: string;
  recommendation: string;
  sourceUrl: string;
  status: string;
};

const benefits: Record<CreditCardCatalogId, Omit<CardBenefit, "name">> = {
  "hyundai-z-work-edition2": {
    headline: "출퇴근·생활 5개 영역 10% 청구 할인",
    annualFee: "연 2만원",
    performance: "전월 50만원 / 100만원",
    status: "발급 중",
    image: {
      src: "/images/credit-cards/hyundai-z-work-edition2.png",
      alt: "현대카드 Z work Edition2 대표 플레이트",
      width: 604,
      height: 956,
    },
    benefits: [
      "온라인몰·편의점·지정 커피·대중교통·도서 영역별 10% 할인",
      "전월 50만원이면 영역별 월 6천원, 100만원이면 영역별 월 1만원 할인",
      "5개 영역을 모두 채우면 월 최대 3만원 또는 5만원 할인",
    ],
    recommendation: "할인 제외 실적 50만원을 유지할 수 있는 달에 대상 영역 전용으로 사용하세요. 50만원 구간은 영역별 월 6만원 결제까지 효율이 가장 좋습니다.",
    caution: "할인받은 결제 건 전체가 다음 달 실적에서 빠집니다. 대상점은 대부분 1일 1회이며, 후불형 기후동행카드 이용은 2026년 8월 31일 종료됩니다.",
    sourceUrl: "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=ZWE2",
  },
  "hyundai-smilecard-edition2": {
    headline: "실적 없이 스마일캐시 1~2% 적립",
    annualFee: "연 1만원",
    performance: "조건 없음",
    status: "신규 발급 종료 · 2023.12",
    image: {
      src: "/images/credit-cards/hyundai-smilecard-edition2.png",
      alt: "SmileCard Edition2 대표 플레이트",
      width: 200,
      height: 316,
    },
    benefits: [
      "스마일페이 가맹점에서 스마일페이로 결제하면 2% 적립",
      "해외 가맹점 2%, 그 외 국내외 가맹점 1% 적립",
      "전월 실적과 적립 한도 제한 없음",
    ],
    recommendation: "Z work나 네이버 카드의 실적·한도가 부족할 때 쓰는 범용 카드입니다. 특히 G마켓·옥션의 스마일페이 결제와 해외 결제에 우선 사용하세요.",
    caution: "스마일페이 2%는 지원 가맹점에서 스마일페이로 결제해야 적용됩니다. 무이자할부와 공과금·상품권 등은 적립에서 제외됩니다.",
    sourceUrl: "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=ESPE2",
  },
  "hyundai-nexon": {
    headline: "전월 30만원이면 넥슨 포인트 2% 적립",
    annualFee: "연 1만원",
    performance: "전월 30만원",
    status: "신규 발급 종료 · 2026.01",
    image: {
      src: "/images/credit-cards/hyundai-nexon.png",
      alt: "넥슨 현대카드 대표 플레이트",
      width: 492,
      height: 780,
    },
    benefits: [
      "국내외 가맹점 기본 0.5%, 전월 30만원 이상이면 추가 1.5% 적립",
      "추가 적립은 월 이용금액 1천만원까지, 기본 적립은 한도 없음",
      "포인트는 넥슨캐시와 1:1 교환하고 넥슨 게임 상품에 사용 가능",
    ],
    recommendation: "넥슨 포인트를 확실히 쓴다면 일반 생활비 30만원을 집중해 2%를 확보하세요. 넥슨 게임 결제도 적립되지만 실적에는 포함되지 않습니다.",
    caution: "넥슨 결제액은 전월 30만원 실적에서 제외됩니다. 포인트 사용처가 제한되고 적립월부터 60개월 후 소멸하므로 게임 이용이 적다면 SmileCard가 더 단순합니다.",
    sourceUrl: "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=NXHC",
  },
  "hyundai-naver": {
    headline: "네이버 쇼핑 5% 적립과 멤버십 이용권",
    annualFee: "연 1만원",
    performance: "전월 30만원",
    status: "신규 발급 종료 · 2025.01",
    image: {
      src: "/images/credit-cards/hyundai-naver.png",
      alt: "네이버 현대카드 대표 플레이트",
      width: 200,
      height: 317,
    },
    benefits: [
      "네이버플러스 적립 대상 상품은 월 이용금액 20만원까지 5% 적립",
      "그 외 국내외 가맹점은 한도 없이 1% 적립",
      "정기결제 수단 등록 시 네이버플러스 멤버십 월 이용권 제공",
    ],
    recommendation: "네이버플러스 적립 대상 쇼핑을 월 20만원까지 채우고, 나머지 인정 결제 10만원으로 실적을 맞추면 핵심 혜택을 모두 활용하기 쉽습니다.",
    caution: "5%는 결제 화면에 네이버플러스 적립 대상 아이콘이 있는 주문만 적용됩니다. 전월 30만원 미달 시 다음 달 적립과 멤버십 혜택이 제공되지 않습니다.",
    sourceUrl: "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=NVHC",
  },
  "hyundai-zero-edition2-discount": {
    headline: "실적·한도 없이 0.7~1.5% 청구 할인",
    annualFee: "연 1만원",
    performance: "조건 없음",
    status: "신규 발급 종료 · 2024.02",
    image: {
      src: "/images/credit-cards/hyundai-zero-edition2-discount.png",
      alt: "현대카드 ZERO Edition2 할인형 대표 플레이트",
      width: 604,
      height: 956,
    },
    benefits: [
      "국내외 모든 가맹점 0.7% 청구 할인",
      "온라인 간편결제·음식점·대형마트·편의점·커피·대중교통 1.5% 할인",
      "할인 횟수와 한도, 전월 실적 조건 없음",
    ],
    recommendation: "실적을 채우지 않는 달의 생활 필수 영역과 온라인 간편결제에 사용하세요. Z work 할인 한도를 소진한 뒤에도 안정적인 대안입니다.",
    caution: "간편결제 1.5%는 온라인 결제가 원칙입니다. 오프라인 간편결제는 음식점·마트 등 생활 필수 업종으로 잡힐 때만 1.5%가 적용되고, 무이자할부는 할인되지 않습니다.",
    sourceUrl: "https://www.hyundaicard.com/cpc/cr/CPCCR0201_01.hc?cardWcd=ZROE2",
  },
};

const priorities = [
  {
    situation: "네이버플러스 적립 상품",
    primary: "Z work 10%",
    fallback: "실적·한도 미충족 시 네이버 5%",
  },
  {
    situation: "G마켓·옥션 / 스마일페이",
    primary: "Z work 10%",
    fallback: "실적·한도 미충족 시 SmileCard 2%",
  },
  {
    situation: "편의점·커피·대중교통",
    primary: "Z work 10%",
    fallback: "넥슨 포인트를 쓰면 넥슨 2%, 아니면 ZERO 1.5%",
  },
  {
    situation: "기타 국내 결제",
    primary: "이번 달 유지할 카드의 실적",
    fallback: "실적 달성 후 SmileCard 1%",
  },
  {
    situation: "해외 결제",
    primary: "SmileCard 2%",
    fallback: "원화결제 대신 현지 통화 선택",
  },
];

export function LedgerCreditCardBenefitGuide({ creditCards }: { creditCards: CreditCard[] }) {
  const summary = summarizeRegisteredCards(creditCards);
  return (
    <section className="mt-6 space-y-4" aria-labelledby="credit-card-benefit-guide-title">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="credit-card-benefit-guide-title" className="font-heading text-lg font-semibold">
            보유 카드 혜택 가이드
          </h2>
          <Badge variant="outline">2026. 8. 28. 공식 자료 기준</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          각 카드를 결제수단으로 등록하거나, 원장·고정 항목의 카드 선택에서 청구 마감일과 결제일을 설정할 수 있습니다.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="보유 카드 요약">
        <SummaryMetric label="보유 카드" value={`${summary.count}장`} />
        <SummaryMetric label="확인된 본인 연회비 합계" value={`연 ${formatCurrency(summary.annualFee)}`} />
        <SummaryMetric label="등록 카드 최소 인정 실적" value={`월 ${formatCurrency(summary.minimumPerformance)}`} />
      </div>

      <p className="text-xs text-muted-foreground">등록 카드 중 상품이 확인된 {summary.knownCount}장의 안내 기준 합계입니다.{summary.unknownCount > 0 ? ` 직접 등록한 ${summary.unknownCount}장의 연회비·실적은 확인되지 않아 합계에서 제외했습니다.` : ""} 실제 청구 연회비와 실적 인정 여부는 카드사에서 확인해주세요.</p>
      <Card>
        <CardHeader>
          <CardTitle role="heading" aria-level={3}>결제 우선순위</CardTitle>
          <CardDescription>
            Z work의 전월 실적과 영역별 할인 한도가 남아 있다는 전제입니다.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>결제 상황</TableHead>
                <TableHead>우선 카드</TableHead>
                <TableHead>대안·조건</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {priorities.map((priority) => (
                <TableRow key={priority.situation}>
                  <TableCell className="font-medium whitespace-normal">{priority.situation}</TableCell>
                  <TableCell className="whitespace-normal">{priority.primary}</TableCell>
                  <TableCell className="min-w-64 whitespace-normal text-muted-foreground">
                    {priority.fallback}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {CREDIT_CARD_CATALOG.map((card) => (
          <BenefitCard
            key={card.id}
            card={{ ...benefits[card.id], name: card.name }}
            catalogCardId={card.id}
            creditCard={findRegisteredCatalogCard(creditCards, card.id)}
          />
        ))}
      </div>

      <p className="text-xs leading-5 text-muted-foreground">
        대표 플레이트 이미지는 실제 보유 디자인과 다를 수 있습니다. 제휴사 정책과 개인별 발급 약관에 따라 혜택이 달라질 수 있으므로 결제 전 현대카드 앱의 ‘내 카드 혜택’을 최종 확인하세요.
      </p>
    </section>
  );
}

function BenefitCard({ card, catalogCardId, creditCard }: { card: CardBenefit; catalogCardId: CreditCardCatalogId; creditCard?: CreditCard }) {
  return (
    <Card size="sm" className="h-full">
      <CardHeader className="grid grid-cols-[4.5rem_1fr] gap-4 border-b sm:grid-cols-[5.5rem_1fr]">
        <div className="grid place-items-center rounded-xl bg-muted/50 px-2 py-3">
          <Image
            src={card.image.src}
            alt={card.image.alt}
            width={card.image.width}
            height={card.image.height}
            sizes="88px"
            className="h-24 w-auto drop-shadow-sm sm:h-28"
          />
        </div>
        <div className="min-w-0 space-y-2 self-center">
          <Badge variant={card.status === "발급 중" ? "secondary" : "outline"}>
            {card.status}
          </Badge>
          <CardTitle role="heading" aria-level={3}>{card.name}</CardTitle>
          <CardDescription>{card.headline}</CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-3">
          <BenefitMetric label="연회비" value={card.annualFee} />
          <BenefitMetric label="혜택 조건" value={card.performance} />
        </dl>

        <div className="space-y-2">
          <p className="text-xs font-semibold text-muted-foreground">핵심 혜택</p>
          <ul className="space-y-1.5 text-sm leading-6">
            {card.benefits.map((benefit) => (
              <li key={benefit} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />
                <span>{benefit}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl bg-primary/5 p-3 ring-1 ring-primary/10">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-primary">
            <Sparkles className="size-3.5" aria-hidden="true" />
            이렇게 사용
          </p>
          <p className="mt-1.5 text-sm leading-6">{card.recommendation}</p>
        </div>

        <div className="flex gap-2 rounded-xl bg-amber-50 p-3 text-amber-950 ring-1 ring-amber-200 dark:bg-amber-950/30 dark:text-amber-100 dark:ring-amber-900">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p className="text-xs leading-5">{card.caution}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CreditCardDialog
            creditCard={creditCard}
            defaultName={card.name}
            catalogCardId={catalogCardId}
            trigger={<Button size="sm" aria-label={`${card.name} ${creditCard ? "결제 정보 수정" : "결제수단으로 등록"}`}>
              {creditCard ? "결제 정보 수정" : "결제수단으로 등록"}
            </Button>}
          />
          {creditCard && <Badge variant="secondary">등록됨</Badge>}
          <Button variant="outline" size="sm" asChild>
            <a
              href={card.sourceUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={`${card.name} 공식 혜택 보기`}
            >
              현대카드 공식 혜택
              <ExternalLink data-icon="inline-end" aria-hidden="true" />
            </a>
          </Button>
        </div>
        {creditCard && <p className="text-xs text-muted-foreground">
          매월 {creditCard.statementClosingDay}일 청구 마감 · {creditCard.paymentDay}일 결제
        </p>}
      </CardContent>
    </Card>
  );
}

function SummaryMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-muted/40 p-3 ring-1 ring-foreground/10">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 font-heading text-lg font-semibold">{value}</p>
    </div>
  );
}

function BenefitMetric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
