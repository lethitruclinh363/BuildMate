import { ArrowRight, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { useI18n } from '@/locales';

export function HeroSection() {
  const { t } = useI18n();

  return (
    <section className="relative min-h-[82vh] overflow-hidden bg-navy-800 text-white">
      <img
        src="/images/hero-home-repair.webp"
        alt={t('landing.heroAlt')}
        loading="eager"
        decoding="async"
        className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-[66%_35%] md:object-[64%_38%] lg:object-[88%_38%] xl:object-right"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(8,42,65,0.74)_0%,rgba(8,42,65,0.54)_46%,rgba(8,42,65,0.82)_100%)] lg:bg-[linear-gradient(180deg,rgba(8,42,65,0.06)_0%,rgba(8,42,65,0)_56%,rgba(8,42,65,0.44)_100%),linear-gradient(90deg,rgba(8,42,65,0.78)_0%,rgba(8,42,65,0.56)_38%,rgba(8,42,65,0.22)_66%,rgba(8,42,65,0.06)_88%,rgba(8,42,65,0.02)_100%)]"
      />

      <div className="relative mx-auto flex min-h-[82vh] max-w-7xl flex-col justify-center px-4 py-20 [text-shadow:0_1px_10px_rgba(7,30,50,0.35)] md:px-8">
        <p className="text-sm font-semibold text-copper-200">
          {t('landing.heroEyebrow')}
        </p>
        <h1 className="mt-5 max-w-3xl font-display text-[2rem] font-semibold leading-[1.12] tracking-tight md:text-5xl lg:text-[3.25rem]">
          {t('brand.slogan')}
        </h1>
        <p className="mt-6 max-w-xl text-base font-normal leading-relaxed text-white/85 md:text-lg">
          {t('brand.subtitle')}
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Button asChild variant="copper" size="lg">
            <Link to="/explore">
              {t('landing.ctaFind')} <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="border-white/25 bg-white/5 text-white hover:bg-white/10">
            <a href="#how">
              <Play className="h-4 w-4" /> {t('landing.ctaHow')}
            </a>
          </Button>
        </div>

        <div className="mt-16 grid max-w-3xl grid-cols-3 gap-6 border-t border-white/15 pt-8">
          {[
            ['12k+', t('landing.statsJobs')],
            ['4.8', t('landing.statsRating')],
            ['3 km', t('landing.statsRadius')],
          ].map(([value, label]) => (
            <div key={label}>
              <p className="font-display text-2xl md:text-3xl">{value}</p>
              <p className="mt-1 text-xs text-white/75 md:text-sm">{label}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
