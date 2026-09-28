"use client";

import { ArrowUpRight, CalendarDays, Check, Pause, Play, Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import styles from "./landing.module.css";

export function LifeOrbit() {
  const [paused, setPaused] = useState(false);

  return (
    <div className={styles.orbit} data-testid="life-orbit" data-motion-paused={paused}>
      <div className={styles.orbitStage} data-testid="orbit-stage" aria-hidden="true">
        <div className={styles.orbitGlow} />
        <svg className={styles.orbitLines} viewBox="0 0 660 340" fill="none">
          <ellipse cx="330" cy="174" rx="268" ry="112" transform="rotate(-18 330 174)" />
          <ellipse cx="330" cy="174" rx="212" ry="95" transform="rotate(24 330 174)" />
          <ellipse cx="330" cy="174" rx="150" ry="142" />
          <ellipse className={styles.orbitRunner} cx="330" cy="174" rx="268" ry="112" transform="rotate(-18 330 174)" pathLength="100" />
          <ellipse className={styles.orbitRunnerSecondary} cx="330" cy="174" rx="212" ry="95" transform="rotate(24 330 174)" pathLength="100" />
          <path d="M 330 8 V 23 M 330 319 V 334 M 19 174 H 34 M 626 174 H 641" />
        </svg>
        <div className={styles.orbitCore}>
          <span className={styles.coreRing} />
          <Sparkles className={styles.coreSpark} />
          <span className={styles.coreTitle}>Life<span>OS</span></span>
          <span className={styles.coreCaption}>ALL IN YOUR ORBIT</span>
        </div>
        <div className={`${styles.floatingCard} ${styles.taskCard}`}>
          <div className={styles.cardEyebrow}><span className={styles.cardDot} /> MAKE IT HAPPEN <ArrowUpRight /></div>
          <p>하나씩, 가볍게.</p>
          <div className={styles.sampleTask}><span><Check /></span> 오늘의 가장 중요한 일</div>
          <div className={styles.sampleTask}><span><Check /></span> 미뤄둔 아이디어 정리</div>
          <div className={styles.taskProgress}><span /></div>
        </div>
        <div className={`${styles.floatingCard} ${styles.calendarCard}`}>
          <div className={styles.cardEyebrow}><CalendarDays /> ROOM FOR LIFE</div>
          <p>함께하는 저녁</p>
          <div className={styles.calendarTime}>18:30 <span>—</span> 20:00</div>
          <div className={styles.calendarBars}><span /><span /><span /><span /><span /><span /><span /></div>
        </div>
        <div className={styles.focusChip}><span /> 나에게 집중하는 시간 <span>25:00</span></div>
        <span className={styles.sceneLabel}>LESS FRICTION. MORE FLOW.</span>
        <span className={styles.orbitStar}>+</span>
      </div>
      <div className={styles.orbitCaption}>
        <span>할 일, 시간, 일상. 나를 중심으로 연결되다.</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={styles.motionToggle}
          aria-label={paused ? "모션 재생" : "모션 일시정지"}
          aria-pressed={paused}
          onClick={() => setPaused((value) => !value)}
        >
          {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        </Button>
      </div>
    </div>
  );
}
