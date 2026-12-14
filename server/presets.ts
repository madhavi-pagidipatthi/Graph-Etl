import type { DataSourceConfig, TargetSchemaField } from '../src/types/graphEtl.ts';

export interface WorkspacePreset {
  id: string;
  name: string;
  description: string;
  targetEntityName: string;
  sources: DataSourceConfig[];
  targetFields: TargetSchemaField[];
  groundTruthMap: Record<string, string>; // `${sourceId}.${entity}.${field}` -> targetFieldId | 'NO_MATCH'
}

export const WORKSPACE_PRESETS: Record<string, WorkspacePreset> = {
  university_students: {
    id: 'university_students',
    name: 'University Student Integration',
    description:
      'Integrates heterogeneous student records across PostgreSQL (Registrar), MongoDB (LMS), and Neo4j (Campus Graph) into a unified student profile.',
    targetEntityName: 'Unified_Student_Record',
    targetFields: [
      {
        id: 'target.canonical_student_id',
        entityName: 'Unified_Student_Record',
        fieldName: 'canonical_student_id',
        dataType: 'string',
        description: 'Canonical university-wide unique student identifier code (e.g., STU-1001).',
        required: true,
        isPrimaryKey: true,
      },
      {
        id: 'target.full_name',
        entityName: 'Unified_Student_Record',
        fieldName: 'full_name',
        dataType: 'string',
        description: 'Complete legal or display name of the enrolled student.',
        required: true,
      },
      {
        id: 'target.primary_email',
        entityName: 'Unified_Student_Record',
        fieldName: 'primary_email',
        dataType: 'string',
        description: 'Normalized institutional email address used for student communication.',
        required: true,
      },
      {
        id: 'target.date_of_birth',
        entityName: 'Unified_Student_Record',
        fieldName: 'date_of_birth',
        dataType: 'timestamp',
        description: 'Student birth date or birth year standardized to ISO-8601 format.',
        required: false,
      },
      {
        id: 'target.academic_department',
        entityName: 'Unified_Student_Record',
        fieldName: 'academic_department',
        dataType: 'string',
        description: 'Academic department, faculty, or engineering branch code/name.',
        required: true,
      },
      {
        id: 'target.grade_point_average',
        entityName: 'Unified_Student_Record',
        fieldName: 'grade_point_average',
        dataType: 'number',
        description: 'Cumulative academic GPA or CGPA on a 4.0 or 10.0 scale.',
        required: false,
      },
      {
        id: 'target.enrollment_date',
        entityName: 'Unified_Student_Record',
        fieldName: 'enrollment_date',
        dataType: 'timestamp',
        description: 'Date when the student matriculated or registered in the university.',
        required: false,
      },
      {
        id: 'target.contact_phone',
        entityName: 'Unified_Student_Record',
        fieldName: 'contact_phone',
        dataType: 'string',
        description: 'Primary mobile or telephone contact number for the student.',
        required: false,
      },
    ],
    sources: [
      {
        id: 'pg_registrar',
        name: 'Registrar PostgreSQL',
        type: 'postgresql',
        connectionUri: 'postgresql://registrar-db.campus.edu:5432/academic_core',
        description: 'Relational SQL schema holding official student enrollment and GPA tables.',
        connected: true,
        rawSchemaText: `CREATE TABLE students (
  student_id VARCHAR(20) PRIMARY KEY,
  student_name VARCHAR(120) NOT NULL,
  student_email VARCHAR(160) UNIQUE NOT NULL,
  dob DATE,
  dept_code VARCHAR(32) NOT NULL,
  gpa_score NUMERIC(4,2),
  enrolled_on TIMESTAMP NOT NULL
);`,
        sampleRecords: [
          {
            student_id: 'STU-1001',
            student_name: 'Aarav Sharma',
            student_email: 'aarav.sharma@campus.edu',
            dob: '2003-05-14',
            dept_code: 'CSE',
            gpa_score: 8.92,
            enrolled_on: '2022-08-18T09:00:00Z',
          },
          {
            student_id: 'STU-1002',
            student_name: 'Meera Krishnan',
            student_email: 'meera.k@campus.edu',
            dob: '2003-11-02',
            dept_code: 'ECE',
            gpa_score: 9.15,
            enrolled_on: '2022-08-19T10:30:00Z',
          },
          {
            student_id: 'STU-1003',
            student_name: 'Rohan Deshmukh',
            student_email: 'rohan.d@campus.edu',
            dob: '2002-07-29',
            dept_code: 'AI&DS',
            gpa_score: 8.45,
            enrolled_on: '2021-08-21T08:45:00Z',
          },
          {
            student_id: 'STU-1004',
            student_name: 'Ananya Verma',
            student_email: 'ananya.verma@campus.edu',
            dob: '2004-01-19',
            dept_code: 'CSE',
            gpa_score: 9.38,
            enrolled_on: '2023-08-15T11:15:00Z',
          },
          {
            student_id: 'STU-1005',
            student_name: 'Vikram Nair',
            student_email: 'vikram.nair@campus.edu',
            dob: '2003-03-08',
            dept_code: 'IT',
            gpa_score: 7.98,
            enrolled_on: '2022-08-20T09:20:00Z',
          },
        ],
      },
      {
        id: 'mongo_lms',
        name: 'LMS MongoDB',
        type: 'mongodb',
        connectionUri: 'mongodb+srv://lms-cluster.campus.edu/learning_portal',
        description: 'NoSQL document collection storing student profiles, grades, and contact metadata.',
        connected: true,
        rawSchemaText: `{
  "collection": "learners",
  "schema": {
    "studentId": "string",
    "name": "string",
    "email_address": "string",
    "birthDate": "string",
    "department": "string",
    "cumulative_grade": "number",
    "registration_ts": "string",
    "phone_contact": "string"
  }
}`,
        sampleRecords: [
          {
            studentId: 'STU-1001',
            name: '  aarav sharma ',
            email_address: 'AARAV.SHARMA@CAMPUS.EDU',
            birthDate: '14-05-2003',
            department: 'Computer Science & Engineering',
            cumulative_grade: 8.924,
            registration_ts: '2022-08-18',
            phone_contact: '+91 98401 22190',
          },
          {
            studentId: 'STU-1002',
            name: 'meera krishnan',
            email_address: 'Meera.K@campus.edu ',
            birthDate: '02-11-2003',
            department: 'Electronics & Communication',
            cumulative_grade: 9.151,
            registration_ts: '2022-08-19',
            phone_contact: '+91 98401 44512',
          },
          {
            studentId: 'STU-1003',
            name: 'Rohan Deshmukh',
            email_address: 'rohan.d@campus.edu',
            birthDate: '29-07-2002',
            department: 'AI & Data Science',
            cumulative_grade: 8.45,
            registration_ts: '2021-08-21',
            phone_contact: '+91 97110 88321',
          },
          {
            studentId: 'STU-1006',
            name: 'Siddharth Rao',
            email_address: 'siddharth.rao@campus.edu',
            birthDate: '11-09-2003',
            department: 'Computer Science & Engineering',
            cumulative_grade: 8.71,
            registration_ts: '2022-08-22',
            phone_contact: '+91 99002 55140',
          },
        ],
      },
      {
        id: 'neo4j_campus',
        name: 'Campus Neo4j Graph',
        type: 'neo4j',
        connectionUri: 'bolt://graph.campus.edu:7687/neo4j',
        description: 'Property graph linking Scholar nodes to academic faculties and faculty advisors.',
        connected: true,
        rawSchemaText: `// Node Label: (:Scholar)
CREATE CONSTRAINT scholar_id IF NOT EXISTS FOR (s:Scholar) REQUIRE s.StudentID IS UNIQUE;
// Properties on (:Scholar):
// StudentID: STRING (PRIMARY KEY)
// fullName: STRING
// email: STRING
// yearOfBirth: INTEGER
// faculty_name: STRING
// cgpa: FLOAT
// joinedAt: STRING
// advisor_name: STRING
// Relationship: (:Scholar)-[:ENROLLED_IN]->(:Program)`,
        sampleRecords: [
          {
            StudentID: 'STU-1001',
            fullName: 'Aarav Sharma',
            email: 'aarav.sharma@campus.edu',
            yearOfBirth: 2003,
            faculty_name: 'School of Computing',
            cgpa: 8.92,
            joinedAt: '2022-08-18',
            advisor_name: 'Dr. Kavita Iyer',
          },
          {
            StudentID: 'STU-1004',
            fullName: 'Ananya Verma',
            email: 'ananya.verma@campus.edu',
            yearOfBirth: 2004,
            faculty_name: 'School of Computing',
            cgpa: 9.38,
            joinedAt: '2023-08-15',
            advisor_name: 'Dr. Rajesh Menon',
          },
          {
            StudentID: 'STU-1005',
            fullName: 'Vikram Nair',
            email: 'vikram.nair@campus.edu',
            yearOfBirth: 2003,
            faculty_name: 'Information Technology',
            cgpa: 7.98,
            joinedAt: '2022-08-20',
            advisor_name: 'Dr. Suresh Patel',
          },
        ],
      },
    ],
    groundTruthMap: {
      'pg_registrar.students.student_id': 'target.canonical_student_id',
      'pg_registrar.students.student_name': 'target.full_name',
      'pg_registrar.students.student_email': 'target.primary_email',
      'pg_registrar.students.dob': 'target.date_of_birth',
      'pg_registrar.students.dept_code': 'target.academic_department',
      'pg_registrar.students.gpa_score': 'target.grade_point_average',
      'pg_registrar.students.enrolled_on': 'target.enrollment_date',
      'mongo_lms.learners.studentId': 'target.canonical_student_id',
      'mongo_lms.learners.name': 'target.full_name',
      'mongo_lms.learners.email_address': 'target.primary_email',
      'mongo_lms.learners.birthDate': 'target.date_of_birth',
      'mongo_lms.learners.department': 'target.academic_department',
      'mongo_lms.learners.cumulative_grade': 'target.grade_point_average',
      'mongo_lms.learners.registration_ts': 'target.enrollment_date',
      'mongo_lms.learners.phone_contact': 'target.contact_phone',
      'neo4j_campus.Scholar.StudentID': 'target.canonical_student_id',
      'neo4j_campus.Scholar.fullName': 'target.full_name',
      'neo4j_campus.Scholar.email': 'target.primary_email',
      'neo4j_campus.Scholar.yearOfBirth': 'target.date_of_birth',
      'neo4j_campus.Scholar.faculty_name': 'target.academic_department',
      'neo4j_campus.Scholar.cgpa': 'target.grade_point_average',
      'neo4j_campus.Scholar.joinedAt': 'target.enrollment_date',
      'neo4j_campus.Scholar.advisor_name': 'NO_MATCH',
    },
  },
  enterprise_customers: {
    id: 'enterprise_customers',
    name: 'Enterprise Customer & Staff 360',
    description:
      'Aligns customer_name vs client_fullname and employee_id vs staff_number across Billing PostgreSQL, CRM MongoDB, and Support Neo4j.',
    targetEntityName: 'Unified_Client_360',
    targetFields: [
      {
        id: 'target.customer_key',
        entityName: 'Unified_Client_360',
        fieldName: 'customer_key',
        dataType: 'string',
        description: 'Canonical enterprise client identifier across billing and CRM.',
        required: true,
        isPrimaryKey: true,
      },
      {
        id: 'target.full_name',
        entityName: 'Unified_Client_360',
        fieldName: 'full_name',
        dataType: 'string',
        description: 'Full name of the customer or client account holder.',
        required: true,
      },
      {
        id: 'target.email_address',
        entityName: 'Unified_Client_360',
        fieldName: 'email_address',
        dataType: 'string',
        description: 'Primary verified contact email address.',
        required: true,
      },
      {
        id: 'target.created_at',
        entityName: 'Unified_Client_360',
        fieldName: 'created_at',
        dataType: 'timestamp',
        description: 'Account creation or onboarding timestamp in ISO format.',
        required: false,
      },
      {
        id: 'target.total_spend',
        entityName: 'Unified_Client_360',
        fieldName: 'total_spend',
        dataType: 'number',
        description: 'Cumulative billing value or lifetime revenue in USD.',
        required: false,
      },
      {
        id: 'target.subscription_tier',
        entityName: 'Unified_Client_360',
        fieldName: 'subscription_tier',
        dataType: 'string',
        description: 'Commercial plan tier (Enterprise, Growth, Starter).',
        required: false,
      },
      {
        id: 'target.account_manager_id',
        entityName: 'Unified_Client_360',
        fieldName: 'account_manager_id',
        dataType: 'string',
        description: 'Assigned internal employee or staff identifier managing the account.',
        required: false,
      },
    ],
    sources: [
      {
        id: 'pg_billing',
        name: 'Billing PostgreSQL',
        type: 'postgresql',
        connectionUri: 'postgresql://billing-prod.internal:5432/ledger',
        description: 'Relational billing database with customer accounts and invoice totals.',
        connected: true,
        rawSchemaText: `CREATE TABLE customers (
  cust_id VARCHAR(24) PRIMARY KEY,
  customer_name VARCHAR(140) NOT NULL,
  billing_email VARCHAR(160) UNIQUE NOT NULL,
  signup_ts TIMESTAMP NOT NULL,
  acct_balance NUMERIC(10,2),
  tier_code VARCHAR(30),
  employee_id VARCHAR(24)
);`,
        sampleRecords: [
          {
            cust_id: 'CL-401',
            customer_name: 'Nadia Lindqvist',
            billing_email: 'nadia@nordicgrid.io',
            signup_ts: '2024-02-11T14:20:00Z',
            acct_balance: 18450.5,
            tier_code: 'ENTERPRISE',
            employee_id: 'EMP-09',
          },
          {
            cust_id: 'CL-402',
            customer_name: 'Marcus Vance',
            billing_email: 'm.vance@apexlogistics.com',
            signup_ts: '2024-06-03T09:15:00Z',
            acct_balance: 6200.0,
            tier_code: 'GROWTH',
            employee_id: 'EMP-14',
          },
        ],
      },
      {
        id: 'mongo_crm',
        name: 'CRM MongoDB',
        type: 'mongodb',
        connectionUri: 'mongodb+srv://crm.internal/sales_docs',
        description: 'Document collection storing client contacts and lifetime spend.',
        connected: true,
        rawSchemaText: `{
  "collection": "clients",
  "schema": {
    "client_uuid": "string",
    "client_fullname": "string",
    "contact_mail": "string",
    "created_date": "string",
    "lifetime_spend": "number",
    "membership_level": "string",
    "staff_number": "string"
  }
}`,
        sampleRecords: [
          {
            client_uuid: 'CL-401',
            client_fullname: '  nadia lindqvist ',
            contact_mail: 'NADIA@NORDICGRID.IO',
            created_date: '11-02-2024',
            lifetime_spend: 18450.5,
            membership_level: 'Enterprise',
            staff_number: 'EMP-09',
          },
          {
            client_uuid: 'CL-403',
            client_fullname: 'Elena Rostova',
            contact_mail: 'elena@meridianbio.org',
            created_date: '19-09-2024',
            lifetime_spend: 12900.75,
            membership_level: 'Enterprise',
            staff_number: 'EMP-22',
          },
        ],
      },
      {
        id: 'neo4j_support',
        name: 'Support Neo4j Graph',
        type: 'neo4j',
        connectionUri: 'bolt://support-graph.internal:7687/neo4j',
        description: 'Support escalation graph tracking AccountHolder nodes and plan tiers.',
        connected: true,
        rawSchemaText: `// Node Label: (:AccountHolder)
// Properties on (:AccountHolder):
// holderKey: STRING (PRIMARY KEY)
// displayName: STRING
// emailAddr: STRING
// registeredOn: STRING
// totalValue: FLOAT
// planName: STRING`,
        sampleRecords: [
          {
            holderKey: 'CL-402',
            displayName: 'Marcus Vance',
            emailAddr: 'm.vance@apexlogistics.com',
            registeredOn: '2024-06-03',
            totalValue: 6200.0,
            planName: 'Growth',
          },
        ],
      },
    ],
    groundTruthMap: {
      'pg_billing.customers.cust_id': 'target.customer_key',
      'pg_billing.customers.customer_name': 'target.full_name',
      'pg_billing.customers.billing_email': 'target.email_address',
      'pg_billing.customers.signup_ts': 'target.created_at',
      'pg_billing.customers.acct_balance': 'target.total_spend',
      'pg_billing.customers.tier_code': 'target.subscription_tier',
      'pg_billing.customers.employee_id': 'target.account_manager_id',
      'mongo_crm.clients.client_uuid': 'target.customer_key',
      'mongo_crm.clients.client_fullname': 'target.full_name',
      'mongo_crm.clients.contact_mail': 'target.email_address',
      'mongo_crm.clients.created_date': 'target.created_at',
      'mongo_crm.clients.lifetime_spend': 'target.total_spend',
      'mongo_crm.clients.membership_level': 'target.subscription_tier',
      'mongo_crm.clients.staff_number': 'target.account_manager_id',
      'neo4j_support.AccountHolder.holderKey': 'target.customer_key',
      'neo4j_support.AccountHolder.displayName': 'target.full_name',
      'neo4j_support.AccountHolder.emailAddr': 'target.email_address',
      'neo4j_support.AccountHolder.registeredOn': 'target.created_at',
      'neo4j_support.AccountHolder.totalValue': 'target.total_spend',
      'neo4j_support.AccountHolder.planName': 'target.subscription_tier',
    },
  },
};
