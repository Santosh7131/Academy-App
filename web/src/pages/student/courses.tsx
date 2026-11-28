// A student's courses: the list, and one course's tests, kept apart from the class's so a course never looks like part of the class.
// Its marks and results show only on its page. The phone app's course rows (home_screen.dart) and StudentCourseScreen
// (app/lib/features/student/course_screen.dart).
import { useParams, useSearchParams } from 'react-router';
import { EmptyState, ErrorState, LoadingRows, Page, PageHead, useTitle } from '@/components/page';
import { Card, Notice } from '@/components/ui/bits';
import { useSession } from '@/lib/session';
import { studentCoursePath, useStudentCourse, useStudentCourses } from '@/lib/student';
import { CourseList, TestBoard } from './home';

export function StudentCoursesPage() {
  useTitle('Courses');
  const s = useSession();
  const q = useStudentCourses();
  return (
    <Page className="max-w-4xl">
      <PageHead title="Courses" lead={s.tuition?.name} />
      {q.isPending ? (
        <Card>
          <LoadingRows rows={3} />
        </Card>
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        </Card>
      ) : !q.data.length ? (
        <Card>
          <EmptyState icon="school-line" title="No courses yet">
            When your tutor adds you to a course, it shows up here.
          </EmptyState>
        </Card>
      ) : (
        <>
          {s.classLevel != null && <Notice tone="neutral">Tests here are only for your courses. Your class tests are on Home.</Notice>}
          <CourseList courses={q.data} />
        </>
      )}
    </Page>
  );
}

export function StudentCoursePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const q = useStudentCourse(id);
  const name = q.data?.course.name ?? params.get('name') ?? 'Course';
  useTitle(name);
  return (
    <Page>
      <PageHead title={name} lead="Course" back={{ to: '/s/courses', label: 'Courses' }} />
      {q.isPending ? (
        <Card>
          <LoadingRows rows={4} />
        </Card>
      ) : q.isError ? (
        <Card>
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        </Card>
      ) : (
        <>
          <Notice tone="neutral">This course is separate from your class tests. Its tests and results show only here.</Notice>
          <TestBoard
            tests={q.data.tests}
            // A test or result opened here leads back here: the Results page does not list a course's.
            from={{ to: studentCoursePath(q.data.course), label: q.data.course.name }}
            empty={
              <Card>
                <EmptyState icon="task-line" title="No tests yet">
                  When your tutor gives this course a test, it shows up here.
                </EmptyState>
              </Card>
            }
          />
        </>
      )}
    </Page>
  );
}
