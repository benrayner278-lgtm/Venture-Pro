'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import Sidebar from '@/components/Sidebar';
import Collapsible from '@/components/Collapsible';
import { DesignBrief, MAX_PHOTOS, PORTFOLIO_PLANS, WEBSITE_PRESETS, WebsiteContent, WebsiteSection, randomLayoutSeed } from '@/lib/websiteTemplates';
import { apiFetch } from '@/lib/api';
import PublishPanel from '@/components/PublishPanel';
import AssistantChat from '@/components/AssistantChat';
import { ContactEditor, PortfolioEditor } from '@/components/SiteDetailsEditor';
import { PagePhotos } from '@/components/PagePhotos';
import StyleEditor from '@/components/StyleEditor';
import TextEditPanel from '@/components/TextEditPanel';
import { ContentPath, describePath, getAt, setAt } from '@/lib/contentPath';
import { PageHeader } from '@/components/theme';

type Step = 'form' | 'brief' | 'looks' | 'generating' | 'result';
type BrandKit = {
  positioning: string;
  audience: string;
  personality: string[];
  voice: string;
  palette: { primary: string; accent: string; background: string; rationale: string };
  motifs: string[];
  avoid: string[];
};
// One of the three looks offered before a website is built.
type LookPick = { id: string; name: string; description: string; reason: string; bg: string; surface: string; text: string; accent: string; accentText: string; muted?: string; border?: string; custom?: boolean; suits?: string; mood?: string };
type View = 'preview' | 'style' | 'contact' | 'portfolio';
// The colours and fonts the AI chose for the business. Kept when a preset is picked, so the owner can go back to them.
type BriefLook = Pick<DesignBrief, 'palette' | 'fonts'>;
// What the builder remembers with the site: the preset, the layout shuffle and the AI look.
type BuilderChoices = { themeId: string; shuffle: number; briefDesign: BriefLook | null };

export default function WebsiteBuilderPage() {
  const searchParams = useSearchParams();
  const justLive = searchParams.get('live') === '1';
  const logoBuildId = searchParams.get('logoBuildId') || '';
  const linkedName = searchParams.get('name') || '';
  const [step, setStep] = useState<Step>('form');
  const [formData, setFormData] = useState({
    businessName: '',
    tagline: '',
    audience: '',
    place: '',
    features: '',
    callToAction: '',
    requests: '',
  });
  const [kit, setKit] = useState<BrandKit | null>(null);
  const [content, setContent] = useState<WebsiteContent | null>(null);
  const [looks, setLooks] = useState<LookPick[]>([]);
  const [lookError, setLookError] = useState('');
  const [choosingLook, setChoosingLook] = useState(false);
  // The tools and the assistant can be hidden, so the preview has the room.
  const [toolsOpen, setToolsOpen] = useState(true);
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [themeId, setThemeId] = useState(WEBSITE_PRESETS[0].id);
  const [shuffle, setShuffle] = useState(0);
  const [tweaking, setTweaking] = useState(false);
  // The saved build on the server. Changes build on it, so the AI remembers earlier requests.
  const [buildId, setBuildId] = useState<string | null>(null);
  const [tweakReply, setTweakReply] = useState('');
  const [plan, setPlan] = useState('free');
  const [previousSite, setPreviousSite] = useState<WebsiteContent | null>(null);
  const [redirecting, setRedirecting] = useState(false);
  const [briefDesign, setBriefDesign] = useState<BriefLook | null>(null);
  const portfolioAllowed = PORTFOLIO_PLANS.includes(plan);

  useEffect(() => {
    try {
      const idea = sessionStorage.getItem('vp:idea');
      if (idea) {
        sessionStorage.removeItem('vp:idea');
        setFormData((current) => (current.features.trim() ? current : { ...current, features: idea.slice(0, 2000) }));
      }
    } catch {
      /* storage can be blocked */
    }
    apiFetch('/api/billing/me')
      .then((res) => res.json())
      .then((data) => {
        if (data.accessPlan || data.plan) setPlan(data.accessPlan || data.plan);
      })
      .catch(() => {});
  }, []);

  // Opens the latest page saved on the server, so the builder picks up where the owner left it.
  useEffect(() => {
    if (!linkedName) return;
    setFormData((current) => (current.businessName ? current : { ...current, businessName: linkedName.slice(0, 120) }));
  }, [linkedName]);

  useEffect(() => {
    apiFetch('/api/website/latest')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data?.buildId || !data.content) return;
        const saved = data.builder as BuilderChoices | null;
        setContent(data.content);
        setBuildId(data.buildId);
        if (saved?.themeId && WEBSITE_PRESETS.some((theme) => theme.id === saved.themeId)) setThemeId(saved.themeId);
        if (typeof saved?.shuffle === 'number') setShuffle(saved.shuffle);
        if (saved?.briefDesign?.palette) setBriefDesign(saved.briefDesign);
        setStep('result');
      })
      .catch(() => {});
  }, []);

  // Edits and choices are saved to the server shortly after each change, and again when the owner leaves the builder.
  const pendingSave = useRef<{ buildId: string; content: WebsiteContent; builder: BuilderChoices } | null>(null);
  const storeBuild = (target: { buildId: string; content: WebsiteContent; builder: BuilderChoices }) =>
    apiFetch('/api/website/save', { method: 'POST', json: target }).catch(() => {});

  useEffect(() => {
    if (!content || !buildId) return;
    pendingSave.current = { buildId, content, builder: { themeId, shuffle, briefDesign } };
    const timer = setTimeout(() => {
      const target = pendingSave.current;
      pendingSave.current = null;
      if (target) storeBuild(target);
    }, 1000);
    return () => clearTimeout(timer);
  }, [content, buildId, themeId, shuffle, briefDesign]);

  useEffect(
    () => () => {
      if (pendingSave.current) storeBuild(pendingSave.current);
    },
    [],
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const requestContent = async (extra: { currentContent?: WebsiteContent; instruction?: string; buildId?: string; look?: string | LookPick; kit?: BrandKit | null; freshDirection?: boolean }) => {
    const response = await apiFetch('/api/website/generate', {
      method: 'POST',
      json: { ...formData, logoBuildId: logoBuildId || undefined, ...extra },
    });
    const data = await response.json();
    if (!response.ok || !data.content) {
      throw new Error(data.error || 'No content returned');
    }
    return { content: data.content as WebsiteContent, buildId: (data.buildId as string) || null, reply: (data.reply as string) || '' };
  };

  // A new site starts with the owner's saved contact details. The owner can change or blank them for this site.
  const withSavedContact = async (site: WebsiteContent): Promise<WebsiteContent> => {
    if (site.contact && Object.values(site.contact).some(Boolean)) return site;
    try {
      const response = await apiFetch('/api/auth/me');
      if (!response.ok) return site;
      const data = await response.json();
      const saved = data.user?.contact;
      return saved && Object.values(saved).some(Boolean) ? { ...site, contact: saved } : site;
    } catch {
      return site;
    }
  };

  // Step one: read the business and show that reading back. The page is designed only after the owner corrects it.
  const handleGenerateWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookError('');
    if (!formData.businessName.trim() || !formData.features.trim()) {
      setLookError('Business name and what the business offers are required');
      return;
    }
    setChoosingLook(true);
    try {
      const response = await apiFetch('/api/website/kit', { method: 'POST', json: { ...formData, logoBuildId: logoBuildId || undefined } });
      const data = await response.json();
      if (!response.ok || !data.kit) throw new Error(data.error || 'Could not read the business');
      setKit(data.kit);
      setStep('brief');
    } catch (error) {
      setLookError(error instanceof Error ? error.message : 'Could not read the business');
    } finally {
      setChoosingLook(false);
    }
  };

  const chooseLook = async () => {
    setLookError('');
    setChoosingLook(true);
    try {
      const response = await apiFetch('/api/website/looks', { method: 'POST', json: formData });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not choose looks');
      setLooks(data.looks || []);
      setStep('looks');
    } catch (error) {
      setLookError(error instanceof Error ? error.message : 'Could not choose looks');
    } finally {
      setChoosingLook(false);
    }
  };

  const buildWebsite = async (look?: LookPick) => {
    setStep('generating');
    try {
      const result = await requestContent({ look: look?.custom ? look : look?.id, kit });
      setContent(await withSavedContact(result.content));
      setBuildId(result.buildId);
      setTweakReply(result.reply);
      setShuffle(randomLayoutSeed());
      setPreviousSite(null);
      setStep('result');
    } catch (error) {
      console.error('Error generating website:', error);
      alert('Website generation failed. Please try again.');
      setStep(kit ? 'brief' : 'form');
    }
  };

  const tryDirection = async () => {
    if (!content || !buildId) return;
    const before = content;
    setRedirecting(true);
    try {
      const result = await requestContent({
        currentContent: content,
        instruction: 'Try a different direction',
        buildId,
        freshDirection: true,
      });
      setPreviousSite(before);
      setContent(await withSavedContact(result.content));
      setBuildId(result.buildId);
      setTweakReply(result.reply);
    } catch (error) {
      setTweakReply(error instanceof Error ? error.message : 'Could not try another direction');
    } finally {
      setRedirecting(false);
    }
  };

  // Sends one change to the AI. The photos the owner added are sent with the site, so the AI can place them.
  const runChange = async (instruction: string, base: WebsiteContent | null = content) => {
    if (!base || !instruction.trim()) return;
    setEditingPath(null);
    setTweaking(true);
    try {
      // Contact details, portfolio and style are kept by the builder, so they are not sent to the AI.
      const { contact, portfolio, style, ...siteOnly } = base;
      const result = await requestContent({ currentContent: siteOnly, instruction: instruction.trim(), buildId: buildId || undefined });
      setBuildId(result.buildId);
      setTweakReply(result.reply);
      if (JSON.stringify(result.content) === JSON.stringify(siteOnly)) {
        alert('The AI did not change anything. Try describing the change more specifically.');
        return;
      }
      setContent({ ...result.content, contact, portfolio, style });
    } catch (error) {
      console.error('Error applying change:', error);
      const reason = error instanceof Error && error.message ? ` ${error.message}` : '';
      alert(`That change could not be applied.${reason} Please try again.`);
    } finally {
      setTweaking(false);
    }
  };

  // After a change from Chat is approved or undone, the builder shows the live site again, so the preview matches it.
  // Only the site linked to this build is read, so changes to other sites leave the builder alone.
  const refreshFromLive = async (siteId: string) => {
    try {
      const res = await apiFetch(`/api/sites/${siteId}`);
      if (!res.ok) return;
      const data = await res.json();
      if (buildId && data.site?.buildId === buildId && data.site.content) setContent(data.site.content);
    } catch {
      // The preview keeps what it shows if the site cannot be read.
    }
  };

  const [view, setView] = useState<View>('preview');
  const [previewContent, setPreviewContent] = useState<WebsiteContent | null>(null);
  const [html, setHtml] = useState('');
  const [previewError, setPreviewError] = useState('');
  // Maps each clickable piece of text in the preview to its place in the content.
  const [editPaths, setEditPaths] = useState<Record<string, ContentPath>>({});
  const [editingPath, setEditingPath] = useState<ContentPath | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  // Wait for a pause in editing before asking the server for a new preview.
  useEffect(() => {
    const timer = setTimeout(() => setPreviewContent(content), 400);
    return () => clearTimeout(timer);
  }, [content]);

  // The preview sends a message when its text is double-clicked. Only the preview frame is trusted.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.data?.type !== 'edit-text') return;
      const path = editPaths[event.data.id];
      if (path) setEditingPath(path);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [editPaths]);

  const saveEdit = (text: string) => {
    if (!content || !editingPath) return;
    setContent(setAt(content, editingPath, text));
    setEditingPath(null);
  };

  const openPortfolio = () => {
    if (!content) return;
    if (portfolioAllowed && !content.portfolio) {
      const gallery = (content.sections ?? []).find((s): s is Extract<WebsiteSection, { type: 'gallery' }> => s.type === 'gallery');
      setContent({ ...content, portfolio: { title: gallery?.title || 'Our work', items: gallery?.items || [] } });
    }
    setView('portfolio');
  };

  // Adds the portfolio to a page-format site. Each item's photo joins the page's photos, and the AI places the section.
  const addPortfolioToPage = () => {
    if (!content?.portfolio) return;
    const { title, items } = content.portfolio;
    const images = { ...(content.images || {}) };
    const lines = items.map((item) => {
      let photo = '';
      if (item.image) {
        const existing = Object.keys(images).find((key) => images[key] === item.image);
        const key = existing ?? Array.from({ length: MAX_PHOTOS }, (_, n) => `img${n + 1}`).find((k) => !images[k]);
        if (key) {
          images[key] = item.image;
          photo = `; photo: use ${key}`;
        }
      }
      return `- ${item.title || 'Untitled'}: ${item.description || 'no description'}${photo}`;
    });
    const instruction =
      items.length === 0
        ? 'Remove the portfolio section from the page.'
        : `Add a portfolio section titled "${title || 'Our work'}" that shows these projects, each with its photo where one is given. Place it before the call to action. Projects:\n${lines.join('\n')}`;
    return runChange(instruction, content.format === 'page' ? { ...content, images } : content);
  };

  useEffect(() => {
    if (!previewContent) return;
    let cancelled = false;
    apiFetch('/api/sites/preview', { method: 'POST', json: { content: previewContent, themeId, shuffle, editable: true } })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Preview failed');
        if (!cancelled) {
          setHtml(data.html);
          setEditPaths(data.paths || {});
          setPreviewError('');
        }
      })
      .catch((error) => {
        if (!cancelled) setPreviewError(error instanceof Error ? error.message : 'Preview failed');
      });
    return () => {
      cancelled = true;
    };
  }, [previewContent, themeId, shuffle]);

  const downloadWebsite = async () => {
    if (!content || plan === 'free') return;
    // The download is the plain page, without the editing markup the preview uses. Free accounts are refused here.
    const response = await apiFetch('/api/sites/download', { method: 'POST', json: { content, themeId, shuffle } });
    const data = await response.json();
    if (!response.ok) {
      alert(data.error || 'Could not download the website');
      return;
    }
    const url = URL.createObjectURL(new Blob([data.html], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${(content.brand.name || 'website').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-dvh app-bg flex pt-14 md:pt-0">
      <Sidebar />

      <div className="flex-1 flex flex-col min-w-0">
        <PageHeader title="Website Builder" subtitle="Generate a complete website for your business" accent="sky" />
        {justLive && <p className="mx-4 mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100 md:mx-8">Your Starter plan is active. Publish this site when you are ready.</p>}
        {buildId && (
          <p className="mx-4 mt-4 text-sm md:mx-8">
            <Link className="text-gray-300 underline" href={`/logo-builder?websiteBuildId=${encodeURIComponent(buildId)}&name=${encodeURIComponent(formData.businessName || content?.brand?.name || '')}`}>Design a logo for this business</Link>
          </p>
        )}

        <div className="flex-1 overflow-y-auto p-4 md:p-8">
          {step === 'form' && (
            <div className="max-w-2xl">
              <form onSubmit={handleGenerateWebsite} className="space-y-5">
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Business Name</label>
                  <input
                    type="text"
                    name="businessName"
                    value={formData.businessName}
                    onChange={handleInputChange}
                    placeholder="e.g., CloudSync"
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Tagline <span className="normal-case tracking-normal text-gray-600">(optional)</span></label>
                  <input
                    type="text"
                    name="tagline"
                    value={formData.tagline}
                    onChange={handleInputChange}
                    placeholder="e.g., Seamless Cloud Storage for Teams. Leave blank and we will write one."
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Who it is for <span className="normal-case tracking-normal text-gray-600">(optional)</span></label>
                  <input
                    type="text"
                    name="audience"
                    value={formData.audience}
                    onChange={handleInputChange}
                    placeholder="e.g., Local families who want a birthday cake that is not from a supermarket"
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Where you work <span className="normal-case tracking-normal text-gray-600">(optional)</span></label>
                  <input
                    type="text"
                    name="place"
                    value={formData.place}
                    onChange={handleInputChange}
                    placeholder="e.g., A village bakery, or online across the UK"
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">What you offer</label>
                  <textarea
                    name="features"
                    value={formData.features}
                    onChange={handleInputChange}
                    placeholder="e.g., Real-time collaboration, End-to-end encryption, 100GB storage"
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500 resize-none h-24"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Call to Action <span className="normal-case tracking-normal text-gray-600">(optional)</span></label>
                  <input
                    type="text"
                    name="callToAction"
                    value={formData.callToAction}
                    onChange={handleInputChange}
                    placeholder="e.g., Start Free Trial, Get Started Now. Leave blank and we will choose one."
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Anything specific? (optional)</label>
                  <textarea
                    name="requests"
                    value={formData.requests}
                    onChange={handleInputChange}
                    placeholder="e.g., Add a section to show our work, include a contact email hello@example.com"
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition placeholder-gray-500 resize-none h-24"
                  />
                </div>

                {lookError && <p className="text-sm text-red-400">{lookError}</p>}
                <button
                  type="submit"
                  disabled={choosingLook}
                  className="w-full bg-white hover:bg-gray-200 disabled:opacity-50 text-black font-medium text-sm py-3 rounded-xl transition mt-6"
                >
                  {choosingLook ? 'Reading your business…' : 'Read the business'}
                </button>
              </form>
            </div>
          )}

          {step === 'brief' && kit && (
            <div className="max-w-2xl space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-white">This is the reading</h2>
                <p className="text-sm text-gray-400 mt-1">Correct it before the page is designed. Prices, reviews, client names and awards are not invented.</p>
              </div>
              <div className="flex gap-3">
                {[
                  ['Background', kit.palette.background],
                  ['Text', kit.palette.primary],
                  ['Accent', kit.palette.accent],
                ].map(([label, colour]) => (
                  <div key={label} className="flex items-center gap-2 text-xs text-gray-400">
                    <span className="h-8 w-8 rounded-lg border border-white/10" style={{ background: colour }} />
                    {label}
                  </div>
                ))}
              </div>
              <p className="text-sm text-gray-400">{kit.palette.rationale}</p>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">What the business is</label>
                <textarea
                  value={kit.positioning}
                  onChange={(e) => setKit({ ...kit, positioning: e.target.value })}
                  className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 outline-none transition resize-none h-24"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">Who it is for</label>
                <textarea
                  value={kit.audience}
                  onChange={(e) => setKit({ ...kit, audience: e.target.value })}
                  className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 outline-none transition resize-none h-20"
                />
              </div>
              <div>
                <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-2">How it should sound</label>
                <textarea
                  value={kit.voice}
                  onChange={(e) => setKit({ ...kit, voice: e.target.value })}
                  className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 outline-none transition resize-none h-20"
                />
              </div>
              {kit.avoid?.length > 0 && <p className="text-sm text-gray-400">It should not look like {kit.avoid.join(', ')}.</p>}
              {lookError && <p className="text-sm text-red-400">{lookError}</p>}
              <div className="flex flex-wrap gap-3 items-center">
                <button type="button" onClick={() => buildWebsite(undefined)} className="bg-white text-black px-4 py-2 rounded-xl text-sm font-medium">
                  Design the website
                </button>
                <button type="button" onClick={chooseLook} disabled={choosingLook} className="border border-white/10 text-gray-200 px-4 py-2 rounded-xl text-sm disabled:opacity-50">
                  {choosingLook ? 'Choosing looks…' : 'Choose a look instead'}
                </button>
                <button type="button" onClick={() => setStep('form')} className="text-sm text-gray-400 hover:text-white">
                  Back
                </button>
              </div>
            </div>
          )}

          {step === 'looks' && (
            <div className="max-w-4xl space-y-6">
              <div>
                <h2 className="text-lg font-semibold text-white">Choose a look</h2>
                <p className="text-sm text-gray-400 mt-1">These change the colours. The reading of the business stays the same.</p>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                {looks.map((look) => (
                  <div key={look.id} className="rounded-2xl border border-white/10 p-4 flex flex-col gap-3">
                    <div className="rounded-xl p-4" style={{ background: look.bg, color: look.text }}>
                      <p className="text-xs opacity-70">Preview</p>
                      <p className="text-lg font-semibold">{look.name}</p>
                      <span className="mt-2 inline-block rounded-md px-3 py-1 text-xs font-medium" style={{ background: look.accent, color: look.accentText }}>
                        Get in touch
                      </span>
                    </div>
                    <p className="text-sm text-gray-200">{look.description}</p>
                    <p className="text-xs text-gray-400 flex-1">{look.reason}</p>
                    <button type="button" onClick={() => buildWebsite(look)} className="bg-white text-black px-4 py-2 rounded-xl text-sm font-medium">
                      Use this look
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-3 items-center">
                <button type="button" onClick={() => buildWebsite(undefined)} className="border border-white/10 text-gray-200 px-4 py-2 rounded-xl text-sm">
                  Design from the reading instead
                </button>
                <button type="button" onClick={() => setStep('brief')} className="text-sm text-gray-400 hover:text-white">
                  Back
                </button>
              </div>
            </div>
          )}

          {step === 'generating' && (
            <div className="flex flex-col items-center justify-center h-96">
              <div className="animate-spin rounded-full h-16 w-16 border-t-2 border-b-2 border-white/40 mb-4"></div>
              <p className="text-gray-300 text-lg">Building your website...</p>
            </div>
          )}

          {step === 'result' && content && (
            <div className="flex flex-col gap-6 lg:h-[calc(100dvh-9rem)] lg:flex-row lg:gap-5">
              {toolsOpen && (
              <aside className="w-full lg:w-72 xl:w-80 shrink-0 space-y-6 lg:overflow-y-auto lg:pr-2">
                {content.format !== 'page' && (
                <div>
                  <label className="block text-xs font-medium uppercase tracking-wider text-gray-500 mb-3">Style</label>
                  <select
                    value={content.design?.palette ? 'brief' : themeId}
                    onChange={(e) => {
                      if (e.target.value === 'brief') {
                        // Going back to the look the AI designed for this business.
                        if (!briefDesign) return;
                        setContent({ ...content, design: { ...content.design, palette: briefDesign.palette, fonts: briefDesign.fonts } });
                        return;
                      }
                      // Keep the AI's look before a preset replaces it, so the owner can switch back.
                      if (content.design?.palette) setBriefDesign({ palette: content.design.palette, fonts: content.design.fonts });
                      setThemeId(e.target.value);
                      setContent({ ...content, design: { ...content.design, palette: undefined, fonts: undefined } });
                    }}
                    className="w-full px-4 py-3 bg-white/[0.04] text-gray-100 rounded-xl border border-white/10 focus:border-white/40 focus:ring-2 focus:ring-white/25 outline-none transition"
                  >
                    {(content.design?.palette || briefDesign) && <option value="brief">Designed for your business</option>}
                    {WEBSITE_PRESETS.map((theme) => (
                      <option key={theme.id} value={theme.id}>
                        {theme.name}: {theme.description}
                      </option>
                    ))}
                  </select>
                </div>
                )}

                <Collapsible title="Edit your site">
                  <div className="space-y-1.5">
                    {(
                      [
                        // Style is set in the design for page websites, so only section websites get the style tab.
                        ...(content.format !== 'page' ? [{ id: 'style', label: 'Edit style and fonts' }] : []),
                        { id: 'contact', label: 'Edit contact details' },
                        { id: 'portfolio', label: portfolioAllowed ? 'Edit portfolio and photos' : 'Edit portfolio and photos (Premium)' },
                      ] as { id: View; label: string }[]
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        onClick={() => {
                          setEditingPath(null);
                          if (view === tab.id) return setView('preview');
                          if (tab.id === 'portfolio') return openPortfolio();
                          setView(tab.id);
                        }}
                        className={`w-full px-4 py-2.5 rounded-lg text-left text-sm transition ${
                          view === tab.id ? 'bg-white text-black font-medium' : 'border border-white/10 text-gray-300 hover:bg-white/5'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </Collapsible>

                {editingPath && (
                  <TextEditPanel
                    key={editingPath.join('.')}
                    label={describePath(content, editingPath)}
                    initialText={String(getAt(content, editingPath) ?? '')}
                    multiline={editingPath.includes('paragraphs') || editingPath.includes('description')}
                    onSave={saveEdit}
                    onCancel={() => setEditingPath(null)}
                  />
                )}
                {!editingPath && view === 'preview' && content.format !== 'page' && (
                  <p className="text-xs text-gray-500">Double-click any text in the preview to edit it.</p>
                )}
                {!editingPath && view === 'style' && (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
                    <StyleEditor value={content.style || {}} onChange={(style) => setContent({ ...content, style })} />
                  </div>
                )}
                {!editingPath && view === 'contact' && (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
                    <ContactEditor value={content.contact || {}} onChange={(contact) => setContent({ ...content, contact })} />
                  </div>
                )}
                {!editingPath && view === 'portfolio' && !portfolioAllowed && (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 space-y-3">
                    <p className="text-sm font-medium text-white">The portfolio maker is included in Premium and above.</p>
                    <p className="text-xs text-gray-400">Upgrade to add your own project pages and photos. Your site keeps its existing gallery.</p>
                    <Link href="/billing" className="inline-block bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl text-sm font-medium transition">
                      See plans
                    </Link>
                  </div>
                )}
                {!editingPath && view === 'portfolio' && portfolioAllowed && content.portfolio && (
                  <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5">
                    <PortfolioEditor value={content.portfolio} onChange={(portfolio) => setContent({ ...content, portfolio })} />
                    {content.format === 'page' && (
                      <button
                        onClick={addPortfolioToPage}
                        disabled={tweaking}
                        className="mt-4 w-full bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl transition font-medium text-sm disabled:opacity-50"
                      >
                        {tweaking ? 'Adding to your page...' : 'Add portfolio to my page'}
                      </button>
                    )}
                  </div>
                )}

                {content?.format === 'page' && (
                  <Collapsible title="Your photos" defaultOpen={false}>
                  <PagePhotos
                    images={content.images || {}}
                    onChange={(images) => setContent((current) => (current ? { ...current, images } : current))}
                    onPlace={() => runChange('Place my uploaded photos where they fit best, replacing the stock picture placeholders.')}
                    disabled={tweaking}
                  />
                  </Collapsible>
                )}

                <div className="space-y-2">
                  {content.format !== 'page' && (
                  <button
                    onClick={() => setShuffle(randomLayoutSeed())}
                    className="w-full border border-white/10 hover:bg-white/5 text-gray-200 px-4 py-2.5 rounded-xl transition font-medium text-sm"
                  >
                    Shuffle layout
                  </button>
                  )}
                  {plan === 'free' ? (
                    <a href="/billing" className="block w-full border border-white/15 text-center text-gray-200 px-4 py-2.5 rounded-xl transition font-medium text-sm hover:bg-white/5">
                      Download is on a paid plan
                    </a>
                  ) : (
                  <button
                    onClick={downloadWebsite}
                    className="w-full bg-white hover:bg-gray-200 text-black px-4 py-2.5 rounded-xl transition font-medium text-sm"
                  >
                    Download HTML
                  </button>
                  )}
                  <button
                    onClick={() => {
                      setStep('form');
                      setContent(null);
                      setBuildId(null);
                      setBriefDesign(null);
                      setTweakReply('');
                    }}
                    className="w-full border border-white/10 hover:bg-white/5 text-gray-200 px-4 py-2.5 rounded-xl transition font-medium text-sm"
                  >
                    Create another
                  </button>
                </div>

                <Collapsible title="Publish">
                  <PublishPanel content={content} themeId={themeId} shuffle={shuffle} onShuffleChange={setShuffle} buildId={buildId} />
                </Collapsible>
              </aside>
              )}

              <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button type="button" onClick={() => setToolsOpen((value) => !value)} aria-expanded={toolsOpen} className="border border-white/10 hover:bg-white/5 text-gray-300 px-3 py-1.5 rounded-lg text-xs transition">
                    {toolsOpen ? 'Hide tools' : 'Show tools'}
                  </button>
                  <button type="button" onClick={() => setAssistantOpen((value) => !value)} aria-expanded={assistantOpen} className="border border-white/10 hover:bg-white/5 text-gray-300 px-3 py-1.5 rounded-lg text-xs transition">
                    {assistantOpen ? 'Hide assistant' : 'Show assistant'}
                  </button>
                </div>
                <div className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-3">
                  <p className="text-sm font-medium text-white">You can change all of this at any time.</p>
                  <p className="text-xs text-gray-400 mt-1">
                    The preview stays here while you edit. To update your published site, click Update live site in the Publish panel.
                  </p>
                </div>

                {plan === 'free' && (
                  <p className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
                    Preview – publish to go live. <a href="/billing" className="underline">See plans</a>
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={tryDirection} disabled={redirecting || tweaking} className="border border-white/15 text-gray-200 px-3 py-1.5 rounded-lg text-xs disabled:opacity-40">
                    {redirecting ? 'Trying another direction…' : 'Try a different direction (12 credits)'}
                  </button>
                  {previousSite && (
                    <button type="button" onClick={() => { setContent(previousSite); setPreviousSite(null); }} className="text-xs text-gray-400 hover:text-white">
                      Back to the previous design
                    </button>
                  )}
                </div>

                {previewError && <p className="text-sm text-red-400">{previewError}</p>}

                {/* Scripts are allowed only so double-clicks can be reported. Without same-origin access, the preview cannot reach this page. */}
                <div className="flex-1 min-h-[420px] rounded-2xl overflow-hidden border border-white/[0.08] bg-white/[0.02]">
                  <iframe
                    ref={frameRef}
                    title="Website preview"
                    srcDoc={html}
                    sandbox="allow-scripts"
                    className="w-full h-full bg-black"
                  />
                </div>

              </div>

              {assistantOpen && (
              <div className="flex w-full shrink-0 flex-col lg:w-[340px] xl:w-[380px] min-h-[480px] lg:min-h-0">
                <p className="text-xs font-medium uppercase tracking-wider text-gray-500 mb-1">Assistant</p>
                <p className="text-xs text-gray-500 mb-3">The same assistant as Chat. Ask for a change, and approve it before it goes live.</p>
                <div className="flex-1 min-h-0 flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] overflow-hidden">
                  <AssistantChat compact context="Website Builder" onApplied={refreshFromLive} />
                </div>
              </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
