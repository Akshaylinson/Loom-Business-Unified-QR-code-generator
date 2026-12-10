import {
  BookOpen,
  Calendar,
  ExternalLink,
  Facebook,
  Globe,
  Instagram,
  Linkedin,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Star,
  Twitter,
  Utensils,
  Youtube,
} from 'lucide-react';
import type { LinkType } from '@shared/constants';

export function LinkIcon({ type, className = 'w-5 h-5' }: { type: LinkType; className?: string }) {
  switch (type) {
    case 'instagram':
      return <Instagram className={className} aria-hidden="true" />;
    case 'facebook':
      return <Facebook className={className} aria-hidden="true" />;
    case 'whatsapp':
      return <MessageCircle className={className} aria-hidden="true" />;
    case 'google_reviews':
      return <Star className={className} aria-hidden="true" />;
    case 'google_maps':
      return <MapPin className={className} aria-hidden="true" />;
    case 'website':
      return <Globe className={className} aria-hidden="true" />;
    case 'youtube':
      return <Youtube className={className} aria-hidden="true" />;
    case 'linkedin':
      return <Linkedin className={className} aria-hidden="true" />;
    case 'x':
      return <Twitter className={className} aria-hidden="true" />;
    case 'telegram':
      return <Send className={className} aria-hidden="true" />;
    case 'phone':
      return <Phone className={className} aria-hidden="true" />;
    case 'email':
      return <Mail className={className} aria-hidden="true" />;
    case 'digital_menu':
      return <Utensils className={className} aria-hidden="true" />;
    case 'catalogue':
      return <BookOpen className={className} aria-hidden="true" />;
    case 'booking':
      return <Calendar className={className} aria-hidden="true" />;
    default:
      return <ExternalLink className={className} aria-hidden="true" />;
  }
}
