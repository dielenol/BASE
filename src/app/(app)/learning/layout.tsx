import { LearningNavigation } from "@/components/learning-navigation";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./learning.css";

export default function LearningLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <TooltipProvider>
      <div className="learning-space min-w-0">
        <LearningNavigation />
        {children}
      </div>
    </TooltipProvider>
  );
}
