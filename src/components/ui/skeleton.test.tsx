import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LoadingStatus, Skeleton, SkeletonRegion } from "./skeleton";

describe("Loading primitives", () => {
  it("renders decorative skeleton bars with reduced-motion support inside an accessible region", () => {
    const html = renderToStaticMarkup(
      <SkeletonRegion label="正在读取列表…">
        <Skeleton className="h-4 w-32" />
      </SkeletonRegion>,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("正在读取列表…");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("motion-reduce:animate-none");
  });

  it("renders compact and default LoadingStatus rows with reduced-motion spinners", () => {
    const xs = renderToStaticMarkup(<LoadingStatus size="xs" label="正在核对引用…" />);
    expect(xs).toContain('role="status"');
    expect(xs).toContain("正在核对引用…");
    expect(xs).toContain("size-3.5");
    expect(xs).toContain("motion-reduce:animate-none");

    const sm = renderToStaticMarkup(<LoadingStatus label="正在读取对话…" />);
    expect(sm).toContain("size-4");
    expect(sm).toContain("text-sm");
  });
});
