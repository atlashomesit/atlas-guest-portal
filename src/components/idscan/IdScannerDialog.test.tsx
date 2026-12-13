import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("./idScanApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./idScanApi")>();
  return {
    ...actual,
    scanGuestIdImage: vi.fn(),
    prepareImageForStorage: vi.fn(async (f: File) => f),
  };
});

import IdScannerDialog from "./IdScannerDialog";
import { IdScanUnavailableError, scanGuestIdImage } from "./idScanApi";
import type { IdScanResult } from "./idScanTypes";
import { settle } from "../../test/settle";

const scan = scanGuestIdImage as unknown as ReturnType<typeof vi.fn>;

function result(over: Partial<IdScanResult>): IdScanResult {
  return {
    documentType: "unknown",
    fullName: null,
    dateOfBirth: null,
    yearOfBirth: null,
    gender: null,
    maskedIdNumber: null,
    nationality: null,
    nationalityName: null,
    address: null,
    pincode: null,
    expiryDate: null,
    confidenceScore: 0,
    warnings: [],
    ...over,
  };
}

const photo = (name: string) => new File(["pixels"], name, { type: "image/jpeg" });

async function pickPhoto(file: File) {
  fireEvent.change(screen.getByTestId("id-scan-file-input"), { target: { files: [file] } });
  await settle();
}

const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = vi.fn(() => "blob:preview");
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  cleanup();
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
});

describe("Guest IdScannerDialog", () => {
  it("scans Aadhaar front + back, lets guest edit fields, and confirms", async () => {
    scan
      .mockResolvedValueOnce(
        result({
          documentType: "aadhaar_front",
          fullName: "Priya Nair",
          gender: "Female",
          yearOfBirth: 1994,
          maskedIdNumber: "XXXX-XXXX-4321",
          nationalityName: "India",
          confidenceScore: 0.91,
        }),
      )
      .mockResolvedValueOnce(
        result({
          documentType: "aadhaar_back",
          address: "42 Indiranagar, Bengaluru",
          pincode: "560038",
          confidenceScore: 0.88,
        }),
      );

    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<IdScannerDialog open bookingRef="ATL-1001" lastName="Nair" onClose={vi.fn()} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByTestId("id-scan-choose-aadhaar"));
    await settle();

    const front = photo("aadhaar-front.jpg");
    const back = photo("aadhaar-back.jpg");
    await pickPhoto(front);
    expect(screen.getByTestId("id-scan-skip-back")).toBeInTheDocument();
    await pickPhoto(back);

    expect(scan).toHaveBeenCalledTimes(2);
    expect(scan.mock.calls[0][1]).toMatchObject({ bookingRef: "ATL-1001", lastName: "Nair", hint: "aadhaar_front" });

    expect(screen.getByTestId("id-scan-review")).toBeInTheDocument();
    expect((screen.getByTestId("id-scan-field-fullName") as HTMLInputElement).value).toBe("Priya Nair");
    expect((screen.getByTestId("id-scan-field-pincode") as HTMLInputElement).value).toBe("560038");

    fireEvent.click(screen.getByTestId("id-scan-confirm"));
    await settle();

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: "aadhaar_front",
        front,
        back,
        scanned: true,
      }),
    );
  });

  it("falls back to manual entry when OCR is unavailable (503)", async () => {
    scan.mockRejectedValue(new IdScanUnavailableError("unavailable", "off"));
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<IdScannerDialog open bookingRef="ATL-1001" onClose={vi.fn()} onConfirm={onConfirm} initialDocumentChoice="passport" />);
    await settle();

    const file = photo("passport.jpg");
    await pickPhoto(file);

    expect(screen.getByTestId("id-scan-manual-note")).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("id-scan-field-fullName"), { target: { value: "Rohan Verma" } });
    fireEvent.click(screen.getByTestId("id-scan-confirm"));
    await settle();

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        documentType: "passport",
        front: file,
        scanned: false,
        fields: expect.objectContaining({ fullName: "Rohan Verma" }),
      }),
    );
  });
});
