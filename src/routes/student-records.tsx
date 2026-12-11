import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Check, KeyRound, Link2, LockKeyhole, Send, Upload, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable } from "@/components/app/kit";
import { useStore } from "@/lib/store";
import { courseCategoryName, feeStatus, type Row } from "@/lib/mock";
import { fmtDate, fmtINR } from "@/lib/format";
import { hasMatchingSavedStudentRecord, studentIdForRecord } from "@/lib/student-records";
import { pageHead } from "@/lib/seo";
import { emailDraftHref } from "@/lib/email";
import { studentDemoPassword, studentLmsUserIdPreview } from "@/lib/administration";

export const Route = createFileRoute("/student-records")({
  head: pageHead("Student Records", "Search student profiles and view saved admission records."),
  component: StudentRecords,
});

function localDateString(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function makeDemoQrPattern(seed: string): boolean[][] {
  let state = 0;
  for (const character of seed || "student") {
    state = (state * 31 + character.charCodeAt(0)) >>> 0;
  }
  const nextBit = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state >>> 31 === 1;
  };
  const size = 21;
  const matrix = Array.from({ length: size }, () => Array.from({ length: size }, () => nextBit()));
  const finderOrigins: [number, number][] = [
    [0, 0],
    [14, 0],
    [0, 14],
  ];
  for (const [left, top] of finderOrigins) {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        matrix[top + y][left + x] =
          x === 0 || x === 6 || y === 0 || y === 6 || (x >= 2 && x <= 4 && y >= 2 && y <= 4);
      }
    }
  }
  return matrix;
}

export function StudentRecords({
  embedded = false,
  admissionsToGenerate = [],
}: {
  embedded?: boolean;
  admissionsToGenerate?: Row[];
} = {}) {
  const { data, saveCommittedStudentRecord, settings } = useStore();
  const [profile, setProfile] = useState<Row | null>(null);
  const [credentialsOpen, setCredentialsOpen] = useState(false);
  const [credentialSentKeys, setCredentialSentKeys] = useState<Set<string>>(() => new Set());
  const agreementInput = useRef<HTMLInputElement>(null);

  const rows = useMemo<Row[]>(
    () =>
      data.students
        .map((student, index) => {
          const admission = data.admissions.find((record) => record.regNo === student.regNo);
          const committedRecord = data.committedStudents.find((record) =>
            hasMatchingSavedStudentRecord(
              {
                regNo: student.regNo,
                appNo: admission?.appNo,
                admissionNo: admission?.admissionNo,
                studentId: student.studentId,
              },
              [record],
            ),
          );
          return {
            ...student,
            ...(admission ?? {}),
            ...(committedRecord ?? {}),
            appNo: admission?.appNo,
            admissionNo:
              committedRecord?.admissionNumber ??
              committedRecord?.admissionNo ??
              admission?.admissionNo,
            regNo: committedRecord?.applicationNumber ?? student.regNo,
            balance:
              committedRecord?.balance ??
              (admission ? admission.fee - admission.discount - admission.paid : null),
            admissionStatus: admission?.status ?? "Not admitted",
            committedRecord,
            serialNo: index + 1,
          };
        })
        .filter(
          (student) =>
            !embedded ||
            !admissionsToGenerate.some((admission) =>
              hasMatchingSavedStudentRecord(student, [admission]),
            ),
        )
        .map((student, index) => ({ ...student, serialNo: index + 1 })),
    [data.students, data.admissions, data.committedStudents, embedded, admissionsToGenerate],
  );

  const selectedStudent = profile
    ? (rows.find((row) => row.regNo === profile.regNo) ?? profile)
    : null;
  const studentProfile = selectedStudent?.committedRecord
    ? selectedStudent.committedRecord
    : selectedStudent;
  const lmsUserIdPreviews = useMemo(() => {
    const usedIds: string[] = [];
    const previews = new Map<string, string>();
    for (const row of rows) {
      const key = String(row.regNo ?? row.studentId ?? row.admissionNo ?? "");
      const preview = studentLmsUserIdPreview(
        row.name,
        row.admissionNo ?? row.admissionNumber ?? row.appNo,
        usedIds,
      );
      if (preview) {
        usedIds.push(preview);
        previews.set(key, preview);
      }
    }
    return previews;
  }, [rows]);
  const selectedRecordKey = String(
    selectedStudent?.regNo ?? selectedStudent?.studentId ?? selectedStudent?.admissionNo ?? "",
  );
  const lmsUserIdPreview = lmsUserIdPreviews.get(selectedRecordKey);
  const demoPassword = studentDemoPassword(
    studentProfile?.name,
    studentProfile?.admissionNumber ??
      studentProfile?.admissionNo ??
      studentProfile?.applicationNumber ??
      studentProfile?.studentId ??
      selectedRecordKey,
  );
  const demoQrPattern = useMemo(() => makeDemoQrPattern(selectedRecordKey), [selectedRecordKey]);
  const initials =
    studentProfile?.name
      ?.split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part: string) => part[0])
      .join("")
      .toUpperCase() || "?";
  const showValue = (value: unknown) =>
    value === undefined || value === null || value === "" ? "Not provided" : String(value);
  const showDate = (value: unknown) =>
    typeof value === "string" && value ? fmtDate(value) : "Not provided";
  const showMoney = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? fmtINR(value) : "Not provided";
  const fields = studentProfile
    ? ([
        ["Full Name", showValue(studentProfile.name)],
        [
          "Admission No.",
          showValue(
            studentProfile.admissionNumber ??
              studentProfile.admissionNo ??
              studentProfile.appNo ??
              studentProfile.regNo,
          ),
        ],
        ["Date of Birth", showDate(studentProfile.dob)],
        ["Gender", showValue(studentProfile.gender)],
        ["Contact Number", showValue(studentProfile.mobile)],
        ["Email Address", showValue(studentProfile.email)],
        ["Address", showValue(studentProfile.address)],
        ["Guardian Name", showValue(studentProfile.guardian)],
        ["Guardian Contact Number", showValue(studentProfile.guardianMobile)],
        ["Qualification", showValue(studentProfile.qualification)],
        ["Course Name", showValue(courseCategoryName(studentProfile.course))],
        ["Admission Date", showDate(studentProfile.admissionDate)],
        ["Total Course Fees", showMoney(studentProfile.fee)],
      ] as [string, unknown][])
    : [];
  const agreementStatus = String(studentProfile?.agreementStatus ?? "Pending");
  const handbookStatus = String(studentProfile?.handbookStatus ?? "Pending");
  const updateInstituteWorkflowFor = (
    student: Row,
    updates: Partial<Row>,
    successMessage: string,
  ): boolean => {
    try {
      const currentRecord = student.committedRecord ?? {};
      const currentProfile = { ...student, ...currentRecord };
      const applicationNumber =
        currentProfile.applicationNumber ?? currentProfile.regNo ?? student.regNo;
      const admissionNumber =
        currentProfile.admissionNumber ??
        currentProfile.admissionNo ??
        student.admissionNo ??
        currentProfile.appNo ??
        student.appNo;
      saveCommittedStudentRecord({
        ...student,
        ...currentRecord,
        studentId: studentIdForRecord(currentProfile, settings.prefixes.student),
        admissionNumber,
        applicationNumber,
        committedAt: currentRecord.committedAt ?? new Date().toISOString(),
        ...updates,
      });
      toast.success(successMessage);
      return true;
    } catch (error) {
      console.error("Failed to update institute visit workflow", error);
      toast.error(
        error instanceof Error
          ? `Could not update institute visit details: ${error.message}`
          : "Could not update institute visit details. Please try again.",
      );
      return false;
    }
  };
  const updateInstituteWorkflow = (updates: Partial<Row>, successMessage: string) => {
    if (!selectedStudent || !studentProfile) return false;
    return updateInstituteWorkflowFor(selectedStudent, updates, successMessage);
  };

  const openCredentialEmailDraft = () => {
    if (!studentProfile) return;
    const email = String(studentProfile.email ?? "").trim();
    if (!email) {
      toast.error("No registered email is available for this student.");
      return;
    }

    const studentName = String(studentProfile.name ?? "Student");
    const studentId = studentIdForRecord(studentProfile, settings.prefixes.student);
    const body = `Dear ${studentName},\n\nHere are example LMS credential details for your reference only. They are not active and cannot be used to sign in.\n\nStudent ID: ${studentId || "Not available"}\nExample User ID: ${lmsUserIdPreview || "Not available"}\nExample password: ${demoPassword || "Not available"}\nExample LMS link: https://lms.students.study/login\n\nNo LMS account has been created and no credentials have been saved. Please do not use these examples to sign in.\n\nRegards,\nAdministration Department`;
    const href = emailDraftHref(email, "Example LMS Credentials (Not Active)", body);
    if (!href) {
      toast.error("Could not prepare an email draft for this student.");
      return;
    }

    setCredentialSentKeys((keys) => new Set(keys).add(selectedRecordKey));
    window.location.href = href;
    toast.success("Email draft opened; send it from your email app.");
  };
  const uploadAgreement = (file?: File) => {
    if (!file || !selectedStudent || !studentProfile) return;
    if (file.type !== "application/pdf" && !file.type.startsWith("image/")) {
      toast.error("Choose a PDF or image file for the agreement");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Agreement files must be 2 MB or smaller");
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => toast.error("Could not read the selected agreement. Please try again.");
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        toast.error("Could not read the selected agreement. Please try again.");
        return;
      }
      try {
        const admissionNumber = studentProfile.admissionNumber ?? studentProfile.appNo;
        const applicationNumber = studentProfile.applicationNumber ?? studentProfile.regNo;
        saveCommittedStudentRecord({
          ...selectedStudent,
          ...(selectedStudent.committedRecord ?? {}),
          studentId: studentProfile.studentId ?? applicationNumber ?? studentProfile.regNo,
          admissionNumber,
          applicationNumber,
          agreement: {
            name: file.name,
            type: file.type,
            dataUrl: reader.result,
            uploadedAt: new Date().toISOString(),
          },
          balance:
            studentProfile.balance ??
            (typeof studentProfile.fee === "number"
              ? studentProfile.fee -
                Number(studentProfile.discount ?? 0) -
                Number(studentProfile.paid ?? 0)
              : undefined),
          feeStatus:
            studentProfile.feeStatus ??
            (selectedStudent.admissionStatus !== "Not admitted"
              ? feeStatus(selectedStudent)
              : undefined),
          committedAt: new Date().toISOString(),
        });
        toast.success(`${studentProfile.name}'s agreement was saved`);
      } catch (error) {
        console.error("Failed to save student agreement", error);
        toast.error(
          error instanceof Error
            ? `Could not save agreement: ${error.message}`
            : "Could not save agreement. Please try again.",
        );
      }
    };
    reader.readAsDataURL(file);
  };

  if (!embedded) return null;

  return (
    <div className="student-records-table min-w-0">
      <DataTable
        rows={rows}
        searchKeys={["name", "applicationNumber", "regNo", "admissionNumber", "appNo"]}
        pagination={false}
        onRowDoubleClick={(row) => {
          setProfile(row);
        }}
        columns={[
          {
            key: "serialNo",
            label: "Sl.No",
            sortable: false,
          },
          {
            key: "admissionNo",
            label: "Admission Number",
            render: (row) => {
              const admissionNumber = row.admissionNo ?? row.admissionNumber;
              const applicationNumber =
                row.appNo ?? row.applicationNumber ?? row.regNo ?? row.studentId;
              return (
                <span className="font-mono text-xs">
                  {admissionNumber ??
                    (applicationNumber
                      ? String(applicationNumber).replace(/^APP(?=-)/, "ADM")
                      : "Not provided")}
                </span>
              );
            },
          },
          {
            key: "name",
            label: "Student",
            render: (row) => <span className="font-medium">{row.name}</span>,
          },
          {
            key: "mobile",
            label: "Contact",
            render: (row) => <span className="font-mono text-xs">{row.mobile}</span>,
          },
          { key: "course", label: "Course", render: (row) => courseCategoryName(row.course) },
          {
            key: "instituteVisitDate",
            label: "Visit",
            sortable: false,
            render: (row) => {
              const committedAt =
                typeof row.committedAt === "string" ? new Date(row.committedAt) : undefined;
              const fallbackDate =
                committedAt && Number.isFinite(committedAt.getTime())
                  ? committedAt.toISOString().slice(0, 10)
                  : undefined;
              const visitDate = row.instituteVisitDate || fallbackDate;
              const visitTime =
                row.instituteVisitTime ||
                (committedAt && Number.isFinite(committedAt.getTime())
                  ? committedAt.toLocaleTimeString(undefined, {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Time not set");

              return visitDate ? (
                <div>
                  <p className="leading-4">{showDate(visitDate)}</p>
                  <p className="text-xs leading-4 text-muted-foreground">{String(visitTime)}</p>
                </div>
              ) : (
                <span className="text-muted-foreground">-</span>
              );
            },
          },
        ]}
      />

      <Dialog
        open={!!studentProfile}
        onOpenChange={(open) => {
          if (!open) {
            setProfile(null);
          }
        }}
      >
        <DialogContent
          hideClose
          className="max-h-[calc(100dvh-2rem)] max-w-[calc(100%-1rem)] gap-2 overflow-y-auto p-3 sm:min-h-[360px] sm:max-w-4xl sm:p-4"
        >
          {studentProfile && (
            <>
              <div className="flex items-start gap-3">
                <DialogHeader className="min-w-0 flex-1">
                  <DialogTitle>{studentProfile.name || "Student Profile"}</DialogTitle>
                  {credentialSentKeys.has(selectedRecordKey) && (
                    <p className="text-xs text-muted-foreground">
                      Student ID:{" "}
                      {studentIdForRecord(studentProfile, settings.prefixes.student) ||
                        "Not provided"}
                    </p>
                  )}
                </DialogHeader>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="ml-auto h-8 w-8 shrink-0"
                  aria-label="Close student profile"
                  onClick={() => setProfile(null)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-3 border-t pt-2 md:grid-cols-[200px_minmax(0,1fr)]">
                <div className="flex flex-col items-center gap-1 md:items-start">
                  <Avatar className="h-40 w-full rounded-xl">
                    <AvatarFallback className="rounded-xl text-3xl font-semibold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                </div>
                <section className="grid content-start grid-cols-1 gap-x-3 lg:grid-cols-2">
                  {fields.map(([label, value]) => (
                    <div
                      key={label}
                      className={`border-b py-1 ${label === "Qualification" ? "self-start" : ""}`}
                    >
                      <p className="text-[11px] leading-4 text-muted-foreground">{label}</p>
                      <p className="whitespace-pre-wrap text-xs font-semibold leading-4 text-foreground">
                        {String(value)}
                      </p>
                    </div>
                  ))}
                </section>
              </div>
              <div className="flex flex-wrap justify-end gap-2 border-t pt-2">
                <input
                  ref={agreementInput}
                  type="file"
                  accept="application/pdf,image/*"
                  className="hidden"
                  aria-label="Upload student agreement"
                  onChange={(event) => {
                    uploadAgreement(event.currentTarget.files?.[0]);
                    event.currentTarget.value = "";
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={agreementStatus !== "Signed" || handbookStatus !== "Issued"}
                  onClick={() => setCredentialsOpen(true)}
                >
                  <KeyRound className="h-4 w-4" />
                  Generate Credentials
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => agreementInput.current?.click()}
                >
                  <Upload className="mr-2 h-4 w-4" />
                  Upload Agreement
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={agreementStatus === "Signed" && handbookStatus === "Issued"}
                  onClick={() =>
                    updateInstituteWorkflow(
                      {
                        agreementStatus: "Signed",
                        agreementSignedDate:
                          studentProfile.agreementSignedDate || localDateString(),
                        handbookStatus: "Issued",
                        handbookIssuedDate: studentProfile.handbookIssuedDate || localDateString(),
                      },
                      "Agreement signed and handbook issued",
                    )
                  }
                >
                  <Check className="h-4 w-4" />
                  Agreement &amp; Handbook
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={credentialsOpen} onOpenChange={setCredentialsOpen}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              Student Credentials
            </DialogTitle>
            <p className="text-sm text-muted-foreground">
              {studentProfile?.name || "Selected student"}
            </p>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="flex min-w-0 items-start gap-2 rounded-lg border p-2">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">User ID</p>
                  <p className="break-all font-mono text-xs font-semibold">
                    {lmsUserIdPreview ?? "Cannot create preview: name or admission year is missing"}
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-2 rounded-lg border p-2">
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Student ID</p>
                  <p className="break-all font-mono text-xs font-semibold">
                    {studentProfile
                      ? studentIdForRecord(studentProfile, settings.prefixes.student) ||
                        "Not available"
                      : "Not available"}
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-2 rounded-lg border p-2">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Password</p>
                  <p className="break-all text-xs font-semibold">
                    {demoPassword ?? "Example unavailable (not valid)"}
                  </p>
                </div>
              </div>
              <div className="flex min-w-0 items-start gap-2 rounded-lg border p-2">
                <Link2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Link</p>
                  <p className="break-all text-xs font-semibold">
                    https://lms.students.study/login
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
              <Button type="button" variant="outline" onClick={openCredentialEmailDraft}>
                <Send className="h-4 w-4" />
                Send Credentials
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
