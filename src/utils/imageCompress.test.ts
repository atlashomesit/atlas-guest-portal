import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compressImageFile,
  DEFAULT_MIN_BYTES_TO_COMPRESS,
  ID_MAX_DIMENSION,
  scaleDimensions,
} from "./imageCompress";
import { ID_MAX_EDGE, ID_MSG_HEIC_FAIL, prepareIdFile } from "./idUploadImage";

function makeFile(name: string, type: string, sizeBytes: number): File {
  const bytes = new Uint8Array(sizeBytes);
  return new File([bytes], name, { type });
}

describe("PERF-113: compressImageFile & prepareIdFile", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("bypasses compression for small images strictly below 400 KB", async () => {
    const createBitmapSpy = vi.fn();
    vi.stubGlobal("createImageBitmap", createBitmapSpy);

    const small = makeFile("small-id.jpg", "image/jpeg", DEFAULT_MIN_BYTES_TO_COMPRESS - 1);
    const result = await compressImageFile(small);

    expect(result).toBe(small);
    expect(createBitmapSpy).not.toHaveBeenCalled();
  });

  it("passes through PDFs unchanged even when larger than 400 KB", async () => {
    const createBitmapSpy = vi.fn();
    vi.stubGlobal("createImageBitmap", createBitmapSpy);

    const pdf = makeFile("passport.pdf", "application/pdf", 900 * 1024);
    const result = await compressImageFile(pdf);

    expect(result).toBe(pdf);
    expect(createBitmapSpy).not.toHaveBeenCalled();
  });

  it("scales oversized dimensions preserving aspect ratio", () => {
    expect(scaleDimensions(4000, 3000, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(scaleDimensions(1200, 900, 1600)).toEqual({ width: 1200, height: 900 });
    expect(ID_MAX_EDGE).toBe(ID_MAX_DIMENSION);
    expect(ID_MAX_DIMENSION).toBe(1600);
  });

  it("resizes and compresses oversized images via Canvas.toBlob", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 4000, height: 3000 } as unknown as ImageBitmap)
    );

    const drawImage = vi.fn();
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn().mockReturnValue({ drawImage }),
      toBlob: vi.fn((cb: BlobCallback) => {
        cb(new Blob([new Uint8Array(120 * 1024)], { type: "image/jpeg" }));
      }),
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") return fakeCanvas as unknown as HTMLCanvasElement;
      return origCreateElement(tag);
    });

    const largePhoto = makeFile("aadhaar-camera.png", "image/png", 1200 * 1024);
    const compressed = await compressImageFile(largePhoto, {
      maxDimension: ID_MAX_DIMENSION,
      quality: 0.85,
    });

    expect(fakeCanvas.width).toBe(1600);
    expect(fakeCanvas.height).toBe(1200);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(compressed.name).toBe("aadhaar-camera.jpg");
    expect(compressed.type).toBe("image/jpeg");
    expect(compressed.size).toBe(120 * 1024);
  });

  it("falls back to original file when canvas encoding fails", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn().mockResolvedValue({ width: 3000, height: 2000 } as unknown as ImageBitmap)
    );

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") {
        return {
          width: 0,
          height: 0,
          getContext: vi.fn().mockReturnValue(null),
        } as unknown as HTMLCanvasElement;
      }
      return origCreateElement(tag);
    });

    const largePhoto = makeFile("id-photo.jpg", "image/jpeg", 800 * 1024);
    const result = await compressImageFile(largePhoto);
    expect(result).toBe(largePhoto);
  });

  it("prepareIdFile passes through PDFs, bypasses small images, and reports HEIC decode failure", async () => {
    const pdf = makeFile("id.pdf", "application/pdf", 500 * 1024);
    const pdfRes = await prepareIdFile(pdf);
    expect(pdfRes).toEqual({ ok: true, file: pdf });

    const smallJpg = makeFile("id.jpg", "image/jpeg", 200 * 1024);
    const smallRes = await prepareIdFile(smallJpg);
    expect(smallRes).toEqual({ ok: true, file: smallJpg });

    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unsupported")));
    const heic = makeFile("photo.heic", "image/heic", 600 * 1024);
    const heicRes = await prepareIdFile(heic);
    expect(heicRes).toEqual({ ok: false, error: ID_MSG_HEIC_FAIL });
  });
});
