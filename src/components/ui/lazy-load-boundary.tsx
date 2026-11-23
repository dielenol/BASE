"use client";

import { Component, type ReactNode } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

type LazyLoadBoundaryProps = { children: ReactNode; label: string };

export class LazyLoadBoundary extends Component<LazyLoadBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="flex flex-col gap-2">
        <Alert variant="destructive">
          <AlertTitle>화면을 불러오지 못했습니다</AlertTitle>
          <AlertDescription>{this.props.label} 화면을 열려면 페이지를 새로고침해 주세요.</AlertDescription>
        </Alert>
        <Button type="button" variant="outline" size="content" className="self-start" onClick={() => window.location.reload()}>
          페이지 새로고침
        </Button>
      </div>
    );
  }
}
