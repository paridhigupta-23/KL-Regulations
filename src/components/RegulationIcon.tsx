import React from 'react';
import {
  ArrowLeftRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  FileCheck2,
  Layers,
  Shield,
} from 'lucide-react';
import type { RegulationGroupDef } from '../data/regulations';

interface RegulationIconProps {
  name: RegulationGroupDef['iconName'];
  className?: string;
}

export const RegulationIcon: React.FC<RegulationIconProps> = ({
  name,
  className = 'w-4 h-4',
}) => {
  switch (name) {
    case 'calendar':
      return <CalendarDays className={className} aria-hidden="true" />;
    case 'file-check':
      return <FileCheck2 className={className} aria-hidden="true" />;
    case 'bar-chart':
      return <BarChart3 className={className} aria-hidden="true" />;
    case 'layers':
      return <Layers className={className} aria-hidden="true" />;
    case 'award':
      return <Award className={className} aria-hidden="true" />;
    case 'arrow-left-right':
      return <ArrowLeftRight className={className} aria-hidden="true" />;
    case 'shield':
      return <Shield className={className} aria-hidden="true" />;
    case 'book-open':
    default:
      return <BookOpen className={className} aria-hidden="true" />;
  }
};
