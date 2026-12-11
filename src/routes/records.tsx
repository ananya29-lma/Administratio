import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DataTable, PageHeader } from "@/components/app/kit";
import { useStore } from "@/lib/store";
import { courseCategoryName, feeStatus, TODAY, type Row } from "@/lib/mock";
import { batchCategory } from "@/lib/administration";
import { fmtDate, fmtINR } from "@/lib/format";
import { pageHead } from "@/lib/seo";
import { hasMatchingSavedStudentRecord, nextUniqueAdmissionNumber } from "@/lib/student-records";
import { StudentRecords } from "@/routes/student-records";

export const Route = createFileRoute("/records")({
  head: pageHead(
    "Student Admission Records",
    "Central admission register with student profiles, fees and history.",
  ),
  component: Records,
});

function formValue(value: unknown): string {
  return value === undefined || value === null || value === "" ? "Not provided" : String(value);
}

function formDate(value: unknown): string {
  return typeof value === "string" && value.trim() ? fmtDate(value) : "Not provided";
}

function formCheck(value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return formValue(value);
}

function isDocumentEnclosed(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  return ["true", "yes", "1"].includes(
    String(value ?? "")
      .trim()
      .toLowerCase(),
  );
}

function ageFromDob(value: unknown): string {
  if (typeof value !== "string" || !value) return "Not provided";
  const dob = new Date(`${value}T00:00:00`);
  if (Number.isNaN(dob.getTime())) return "Not provided";
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  if (
    today.getMonth() < dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() < dob.getDate())
  ) {
    age -= 1;
  }
  return age >= 0 ? String(age) : "Not provided";
}

function Records() {
  const { data, saveCommittedStudentRecord, settings } = useStore();
  const [profile, setProfile] = useState<Row | null>(null);

  const rows = useMemo(
    () =>
      data.admissions
        .map((a) => ({
          ...a,
          batch: batchCategory(a.batch, data.batches),
          generated: hasMatchingSavedStudentRecord(a, data.committedStudents),
        }))
        .filter((admission) => !admission.generated)
        .map((admission, index) => ({ ...admission, serialNo: index + 1 })),
    [data.admissions, data.batches, data.committedStudents],
  );

  const p = profile
    ? { ...(data.students.find((s) => s.regNo === profile.regNo) ?? {}), ...profile }
    : null;
  const studentPhotoUrl = p
    ? [p.photoUrl, p.photo, p.avatarUrl, p.avatar].find(
        (value): value is string => typeof value === "string" && value.trim().length > 0,
      )
    : undefined;
  const studentPayments = p
    ? data.payments.filter(
        (payment) =>
          payment.verified === true &&
          (payment.regNo === p.regNo ||
            (p.appNo && payment.appNo === p.appNo) ||
            (p.admissionNo && payment.appNo === p.admissionNo)),
      )
    : [];
  const paymentTotal = studentPayments.reduce(
    (total, payment) => total + Number(payment.amount ?? 0),
    0,
  );
  const totalPaid = paymentTotal || Number(p?.paid ?? 0);
  const totalFees = Number(p?.fee ?? 0);
  const payable = p ? totalFees - Number(p.discount ?? 0) : 0;
  const balance = Math.max(0, payable - totalPaid);
  const formField = (label: string, value: unknown, className = "") => (
    <div className={`min-w-0 border-b py-1.5 ${className}`}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium">{formValue(value)}</dd>
    </div>
  );
  const formSectionHeading = (title: string) => (
    <h3 className="border-b pb-1 text-sm font-semibold text-foreground">{title}</h3>
  );
  const commitToStudentRecord = () => {
    if (!p?.regNo || !data.students.some((student) => student.regNo === p.regNo)) {
      toast.error("Could not find this student in Student Records");
      return;
    }
    try {
      const student = data.students.find((item) => item.regNo === p.regNo);
      const visitScheduledAt = new Date();
      const instituteVisitDate = `${visitScheduledAt.getFullYear()}-${String(visitScheduledAt.getMonth() + 1).padStart(2, "0")}-${String(visitScheduledAt.getDate()).padStart(2, "0")}`;
      const instituteVisitTime = `${String(visitScheduledAt.getHours()).padStart(2, "0")}:${String(visitScheduledAt.getMinutes()).padStart(2, "0")}`;
      const admissionNumber = nextUniqueAdmissionNumber(
        [...data.admissions, ...data.committedStudents],
        settings.prefixes.admission,
        TODAY.slice(0, 4),
      );
      saveCommittedStudentRecord({
        ...student,
        ...p,
        studentId: p.studentId ?? student?.studentId ?? p.regNo,
        applicationNumber: p.regNo,
        admissionNo: admissionNumber,
        admissionNumber,
        instituteVisitStatus: "Visit Scheduled",
        instituteVisitDate,
        instituteVisitTime,
        photoUrl: studentPhotoUrl ?? student?.photoUrl ?? student?.avatarUrl,
        balance: payable - Number(p.paid ?? 0),
        feeStatus: feeStatus(p),
        committedAt: new Date().toISOString(),
      });
      toast.success(`${p.name}'s details were saved to Student Records`);
      setProfile(null);
    } catch (error) {
      console.error("Failed to save student admission record", error);
      toast.error(
        error instanceof Error
          ? `Could not save student record: ${error.message}`
          : "Could not save student record. Please try again.",
      );
    }
  };
  return (
    <div className="space-y-6">
      <PageHeader
        title="Student Admission Records"
        description="Central register of every admitted student."
      />
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="min-w-0 space-y-3">
          <h2 className="text-base font-semibold">Generate Admission</h2>
          <DataTable
            rows={rows}
            searchKeys={["admissionNo", "appNo", "regNo", "name", "mobile"]}
            pagination={false}
            onRowDoubleClick={setProfile}
            columns={[
              {
                key: "serialNo",
                label: "Sl.No",
                sortable: false,
                render: (r) => r.serialNo,
              },
              {
                key: "regNo",
                label: "Application No",
                render: (r) => <span className="font-mono text-xs">{r.regNo}</span>,
              },
              {
                key: "name",
                label: "Student",
                render: (r) => <span className="font-medium">{r.name}</span>,
              },
              {
                key: "mobile",
                label: "Contact Number",
                render: (r) => <span className="font-mono text-xs">{r.mobile}</span>,
              },
              { key: "course", label: "Course", render: (r) => courseCategoryName(r.course) },
            ]}
          />
        </section>
        <section className="min-w-0 space-y-3">
          <h2 className="text-base font-semibold">Students Record</h2>
          <StudentRecords embedded admissionsToGenerate={rows} />
        </section>
      </div>

      <Dialog open={!!p} onOpenChange={(o) => !o && setProfile(null)}>
        <DialogContent className="max-h-[90dvh] max-w-[calc(100%-2rem)] gap-3 overflow-y-auto p-4 sm:max-w-5xl sm:p-5">
          {p && (
            <div className="student-detail-dashboard flex min-h-0 flex-col gap-3">
              <style>{`
                @media print {
                  @page { size: landscape; margin: 0.35in; }
                  body * { visibility: hidden !important; }
                  .student-detail-dashboard, .student-detail-dashboard * { visibility: visible !important; }
                  .student-detail-dashboard { position: fixed !important; inset: 0 !important; width: 100% !important; height: auto !important; overflow: visible !important; padding: 0 !important; background: white !important; }
                  .student-detail-dashboard .print-hidden { display: none !important; }
                  .student-detail-dashboard section { break-inside: avoid; }
                }
              `}</style>
              <div className="print-hidden flex items-start gap-3 border-b pb-3 pr-8">
                <DialogHeader className="min-w-0 flex-1">
                  <DialogTitle>Student Details: {formValue(p.name)}</DialogTitle>
                </DialogHeader>
              </div>

              <div className="grid gap-3 border-b pb-3 sm:grid-cols-2">
                <section className="flex min-w-0 items-center gap-3">
                  <Avatar className="h-20 w-20 shrink-0 rounded-xl">
                    <AvatarFallback className="rounded-xl text-3xl font-semibold">
                      {String(p.name ?? "")
                        .trim()
                        .charAt(0)
                        .toUpperCase() || "?"}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 space-y-1">
                    <h2 className="truncate text-sm font-semibold">{formValue(p.name)}</h2>
                    <p className="text-xs text-muted-foreground">
                      Application No:{" "}
                      <span className="font-medium text-foreground">{formValue(p.regNo)}</span>
                    </p>
                    <p className="text-xs">Course: {formValue(p.course)}</p>
                    <p className="text-xs">Date: {formDate(p.appDate ?? p.regDate)}</p>
                  </div>
                </section>
                <section className="min-w-0">
                  <h3 className="mb-1 text-sm font-semibold">Payment Summary</h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {[
                      ["Total Fees", fmtINR(totalFees)],
                      ["Total Paid", fmtINR(totalPaid)],
                      ["Outstanding Balance", fmtINR(balance)],
                      ["Next Due Date", formDate(p.dueDate)],
                    ].map(([label, value]) => (
                      <div key={label} className="min-w-0">
                        <dt className="text-xs text-muted-foreground">{label}</dt>
                        <dd className="mt-0.5 break-words text-sm font-semibold">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              </div>

              <div className="flex flex-col gap-3 sm:grid sm:grid-cols-2 sm:items-start sm:gap-x-6 sm:gap-y-3">
                <div className="contents sm:flex sm:min-w-0 sm:flex-col sm:gap-3">
                  <section className="order-1 min-w-0">
                    {formSectionHeading("1. Personal Details")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {formField("Date of Birth", formDate(p.dob))}
                      {formField("Age", ageFromDob(p.dob))}
                      {formField("Gender", p.gender)}
                      {formField("Mobile Number", p.mobile)}
                      {formField("Email", p.email)}
                      {formField("Permanent Address", p.address)}
                    </dl>
                  </section>

                  <section className="order-3 min-w-0">
                    {formSectionHeading("3. Educational Qualification / Work Experience")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {formField("Qualification / Role", p.qualification)}
                      {formField("Institute / Company", p.prevInstitution)}
                      {formField("Year of Passing", p.qualificationYear)}
                      {formField("Percentage / Grade", p.gradePercent)}
                    </dl>
                  </section>

                  <section className="order-5 min-w-0">
                    {formSectionHeading("5. Course Preference")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {formField("Course Applied For", courseCategoryName(p.course))}
                      {formField("Fee Plan Preferred", p.feePlanPreferred)}
                      {formField(
                        "Instalments",
                        formCheck(
                          p.instalments ??
                            p.installments ??
                            (p.feePlanPreferred === "Installment"
                              ? true
                              : p.feePlanPreferred === "Full Payment"
                                ? false
                                : undefined),
                        ),
                      )}
                      {formField("Preferred Number of Instalments", p.preferredInstallments)}
                    </dl>
                  </section>
                </div>

                <div className="contents sm:flex sm:min-w-0 sm:flex-col sm:gap-3">
                  <section className="order-2 min-w-0">
                    {formSectionHeading("2. Guardian Details")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {formField(
                        "Guardian Name and Relation",
                        p.guardianRelationship
                          ? `${formValue(p.guardian)} (${formValue(p.guardianRelationship)})`
                          : p.guardian,
                      )}
                      {formField("Guardian Mobile Number", p.guardianMobile)}
                    </dl>
                  </section>

                  <section className="order-4 min-w-0">
                    {formSectionHeading("4. Lead Source & Reference")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                      {formField("Lead Source", p.source)}
                      {formField(
                        "More Details",
                        p.sourceDetails ??
                          p.referenceDetails ??
                          p.reference ??
                          p.otherSourceDetails,
                      )}
                    </dl>
                  </section>

                  <section className="order-6 min-w-0">
                    {formSectionHeading("6. Documents Enclosed")}
                    <dl className="grid grid-cols-1 gap-x-4 sm:grid-cols-3">
                      {[
                        ["ID Proof", p.idEnclosed ?? p.docs?.id],
                        ["Latest Marksheet", p.qualificationEnclosed ?? p.docs?.marksheet],
                        ["Passport-size Photos", p.photoEnclosed ?? p.docs?.photo],
                      ].map(([label, isSubmitted]) => {
                        const submitted = isDocumentEnclosed(isSubmitted);
                        return (
                          <div key={label} className="min-w-0 border-b py-1.5">
                            <dt className="text-xs text-muted-foreground">{label}</dt>
                            <dd className="mt-0.5 text-sm font-medium">
                              {submitted ? "Submitted" : "Not provided"}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  </section>
                  <section className="order-7 min-w-0">
                    {formSectionHeading("7. Declaration")}
                    <p className="pt-1 text-sm leading-relaxed">
                      I declare that the information given in this form is true and correct. I agree
                      to follow the rules and regulations of Skill AI and understand that admission
                      is subject to written approval.
                    </p>
                    <div className="print-hidden mt-2 flex justify-end">
                      <Button type="button" size="sm" onClick={commitToStudentRecord}>
                        Generate Admission
                      </Button>
                    </div>
                  </section>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
