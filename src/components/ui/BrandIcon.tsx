import { FaWhatsapp, FaTelegram, FaPaypal, FaStripe, FaGoogle, FaSlack, FaFigma, FaDropbox, FaAmazon, FaSpotify, FaGithub, FaLinkedin, FaFacebook, FaInstagram, FaYoutube, FaApple, FaMicrosoft, FaShopify, FaWordpress, FaBehance, FaDribbble, FaTrello, FaCreditCard } from "react-icons/fa6";
import { SiUpwork, SiFiverr, SiNotion, SiZoom, SiWise, SiPayoneer, SiFreelancer, SiToptal } from "react-icons/si";
import { cn } from "@/lib/utils";

type Def = { icon: React.ElementType; color: string };
/** Recognised brand → real brand glyph + brand colour (via react-icons / Simple Icons). */
const BRANDS: [RegExp, Def][] = [
  [/whatsapp/i, { icon: FaWhatsapp, color: "#25D366" }], [/telegram/i, { icon: FaTelegram, color: "#27A7E7" }],
  [/upwork/i, { icon: SiUpwork, color: "#14A800" }], [/fiverr/i, { icon: SiFiverr, color: "#1DBF73" }],
  [/freelancer/i, { icon: SiFreelancer, color: "#29B2FE" }], [/toptal/i, { icon: SiToptal, color: "#3863A0" }],
  [/paypal/i, { icon: FaPaypal, color: "#2790C3" }], [/stripe/i, { icon: FaStripe, color: "#635BFF" }],
  [/wise|transferwise/i, { icon: SiWise, color: "#37517E" }], [/payoneer/i, { icon: SiPayoneer, color: "#FF4800" }],
  [/google|gmail|workspace/i, { icon: FaGoogle, color: "#EA4335" }], [/slack/i, { icon: FaSlack, color: "#E01E5A" }],
  [/figma/i, { icon: FaFigma, color: "#F24E1E" }], [/dropbox/i, { icon: FaDropbox, color: "#0061FF" }],
  [/amazon|aws/i, { icon: FaAmazon, color: "#FF9900" }], [/spotify/i, { icon: FaSpotify, color: "#1DB954" }],
  [/github/i, { icon: FaGithub, color: "#8B949E" }], [/linkedin/i, { icon: FaLinkedin, color: "#0A66C2" }],
  [/facebook|meta/i, { icon: FaFacebook, color: "#1877F2" }], [/instagram/i, { icon: FaInstagram, color: "#E4405F" }],
  [/youtube/i, { icon: FaYoutube, color: "#FF0000" }], [/apple|icloud/i, { icon: FaApple, color: "#9CA3AF" }],
  [/microsoft|office|azure/i, { icon: FaMicrosoft, color: "#00A4EF" }],
  [/shopify/i, { icon: FaShopify, color: "#7AB55C" }], [/wordpress/i, { icon: FaWordpress, color: "#21759B" }],
  [/behance/i, { icon: FaBehance, color: "#1769FF" }], [/dribbble/i, { icon: FaDribbble, color: "#EA4C89" }],
  [/trello/i, { icon: FaTrello, color: "#0079BF" }], [/notion/i, { icon: SiNotion, color: "#9CA3AF" }],
  [/zoom/i, { icon: SiZoom, color: "#2D8CFF" }],
];
export const brandOf = (name: string) => BRANDS.find(([re]) => re.test(name))?.[1];

/** Brand glyph on a soft tile. Unknown names fall back to a coloured initial. */
export function BrandIcon({ name, size = 32, className }: { name: string; size?: number; className?: string }) {
  const b = brandOf(name);
  const Icon = b?.icon ?? (name ? null : FaCreditCard);
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-xl", className)}
      style={{ width: size, height: size, background: `${b?.color ?? "hsl(var(--primary))"}1F`, color: b?.color ?? "hsl(var(--primary))" }} aria-hidden="true">
      {Icon ? <Icon size={size * 0.52} /> : <span className="font-display text-xs font-bold" style={{ fontSize: size * 0.4 }}>{name[0]?.toUpperCase()}</span>}
    </span>
  );
}
export const BrandName = ({ name, size = 26 }: { name: string; size?: number }) => (
  <span className="inline-flex items-center gap-2"><BrandIcon name={name} size={size} /><span>{name}</span></span>
);
