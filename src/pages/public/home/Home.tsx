import { useSeo } from '@/lib/seo';
import { graphLd } from '@/lib/catalogue';
import { Hero, DiscoveryBar } from './Hero';
import { Intro, MissionStory } from './Story';
import { Circle, Ecosystem, FAQS, Faq, FinalCta, HowItWorks, Insights, Mentors, ScholarshipSpotlight, Stories, UniversitySpotlight, WhyDaira } from './Sections';
import { useSpotlight } from './shared';
import Vision from './Vision';
import { PortraitSection } from './HeroPortrait';
import { useSeoSettings } from '@/lib/seo';
import { socialLinks } from '@/lib/social';

const TITLE = 'DAIRA: universities, scholarships and mentors for students in Pakistan';
const DESC = 'Discover universities, find scholarships, meet mentors and explore guidance in one place. DAIRA: Connecting Potential. Creating Possibilities.';

/** Moves the soft glow inside a hovered card to the mouse position (mouse only; touch has no hover). */
let glowFrame = 0;
function trackGlow(e: React.PointerEvent<HTMLDivElement>) {
  if (e.pointerType !== 'mouse' || glowFrame) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('.glow-card'); if (!el) return;
  const { clientX, clientY } = e;
  // at most one layout read and style write per frame, instead of one per mouse event
  glowFrame = requestAnimationFrame(() => { glowFrame = 0; const r = el.getBoundingClientRect(); el.style.setProperty('--mx', `${clientX - r.left}px`); el.style.setProperty('--my', `${clientY - r.top}px`); });
}

export default function Home() {
  const { data, loading } = useSpotlight();
  const seoSettings = useSeoSettings(); const sameAs = socialLinks(seoSettings).map((l) => l.url);
  const o = typeof window === 'undefined' ? '' : window.location.origin;
  useSeo({
    path: '/', title: TITLE, description: DESC,
    jsonLd: graphLd(
      { '@type': 'Organization', name: seoSettings?.organization_name || 'DAIRA', url: o + '/', slogan: 'Connecting Potential. Creating Possibilities.', ...(seoSettings?.logo_url ? { logo: seoSettings.logo_url } : {}), ...(sameAs.length ? { sameAs } : {}) },
      { '@type': 'WebSite', name: 'DAIRA', url: o + '/', potentialAction: { '@type': 'SearchAction', target: `${o}/universities?q={search_term_string}`, 'query-input': 'required name=search_term_string' } },
      { '@type': 'FAQPage', mainEntity: FAQS.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) },
    ),
  });
  return (
    <div className="home-btns" onPointerMove={trackGlow}>
      <div className="scroll-progress" aria-hidden />
      <Hero spot={data} />
      <DiscoveryBar />
      <Intro />
      <PortraitSection />
      <MissionStory />
      <div className="home-defer"><Vision /></div>
      <div className="home-defer"><Ecosystem /></div>
      <div className="home-defer"><UniversitySpotlight spot={data} loading={loading} /></div>
      <div className="home-defer"><ScholarshipSpotlight spot={data} loading={loading} /></div>
      <div className="home-defer"><HowItWorks /></div>
      <div className="home-defer"><Mentors /></div>
      <div className="home-defer"><Stories /></div>
      <div className="home-defer"><Insights /></div>
      <div className="home-defer"><WhyDaira /></div>
      <div className="home-defer"><Circle /></div>
      <div className="home-defer"><Faq /></div>
      <FinalCta />
    </div>
  );
}
