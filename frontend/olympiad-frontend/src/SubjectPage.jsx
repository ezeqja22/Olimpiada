/* eslint-disable react-hooks/exhaustive-deps */
import React, { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import axios from "axios";
import { useFeatureSettings } from "./hooks/useFeatureSettings";
import AnimatedLoader from "./components/AnimatedLoader";
import ProblemsFrame from "./components/feed/ProblemsFrame";
import ProblemCard from "./components/feed/ProblemCard";
import EmptyState from "./components/feed/EmptyState";
import PaginationControls from "./components/feed/PaginationControls";
import SearchBar from "./SearchBar";
import { subjectLabel } from "./navigation";
import { useLanguage } from "./context/LanguageContext";
import { useToast } from "./components/ToastProvider";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const PAGE_SIZE = 10;

function SubjectPage() {
  const {lang}=useLanguage(),sq=lang==="sq";
  const { subject } = useParams();

  const [problems, setProblems] = useState([]);
  const [allProblems, setAllProblems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalProblems, setTotalProblems] = useState(0);

  const [voteData, setVoteData] = useState({});
  const [bookmarkData, setBookmarkData] = useState({});
  const [followStatus, setFollowStatus] = useState({});
  const [currentUser, setCurrentUser] = useState(null);

  const [searchQuery, setSearchQuery] = useState("");

  const { showToast } = useToast();

  const { checkFeatureEnabled, showFeatureDisabledAlert } =
    useFeatureSettings();

  const subjectName = subject
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");

  useEffect(() => {
    fetchCurrentUser();
  }, []);

  useEffect(() => {
    setSearchQuery("");
    setCurrentPage(1);
    fetchProblems(1);
  }, [subject]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentPage]);

  const fetchProblems = async (page = 1) => {
    setLoading(true);
    setLoadError(false);

    try {
      const response = await axios.get(
        `${API_URL}/auth/problems/by-subject/${encodeURIComponent(
          subjectName,
        )}?page=${page}&limit=${PAGE_SIZE}`,
      );

      const fetchedProblems = response.data.problems || [];

        setProblems(fetchedProblems);
      setAllProblems(fetchedProblems);
      setTotalPages(response.data.total_pages || 1);
      setTotalProblems(response.data.total_problems || 0);

      await Promise.allSettled([
        fetchVoteData(fetchedProblems),
        fetchBookmarkData(fetchedProblems),
        fetchFollowStatus(fetchedProblems),
      ]);

      } catch (error) {
      console.error("Error fetching problems:", error);

      setLoadError(true);
      setProblems([]);
      setAllProblems([]);
      setTotalPages(1);
      setTotalProblems(0);
    } finally {
      setLoading(false);
    }
  };

  const fetchVoteData = async (problemsList) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        const voteDataMap = {};

        problemsList.forEach((problem) => {
          voteDataMap[problem.id] = {
            like_count: 0,
            dislike_count: 0,
            user_vote: null,
          };
        });

        setVoteData(voteDataMap);
        return;
      }

      const problemIds = problemsList.map((problem) => problem.id);

      const response = await axios.post(
        `${API_URL}/auth/problems/vote-status-bulk`,
        problemIds,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        },
      );

      setVoteData(response.data || {});
    } catch (error) {
      console.error("Error fetching bulk vote data:", error);
    }
  };

  const fetchBookmarkData = async (problemsList) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        const bookmarkDataMap = {};

        problemsList.forEach((problem) => {
          bookmarkDataMap[problem.id] = false;
        });

        setBookmarkData(bookmarkDataMap);
        return;
      }

      const problemIds = problemsList.map((problem) => problem.id);

      const response = await axios.post(
        `${API_URL}/auth/problems/bookmark-status`,
        problemIds,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
          },
        },
      );

      const convertedData = {};

      Object.keys(response.data || {}).forEach((problemId) => {
        convertedData[problemId] = response.data[problemId].isBookmarked;
      });

      setBookmarkData(convertedData);
    } catch (error) {
      console.error("Error fetching bookmark data:", error);
      console.error("Error response:", error.response?.data);
      console.error("Error status:", error.response?.status);
    }
  };

  const fetchFollowStatus = async (problemsList) => {
    try {
      const token = localStorage.getItem("token");
      if (!token) return;

      const followPromises = problemsList.map(async (problem) => {
        if (!problem.author) {
          return {
            authorId: null,
            isFollowing: false,
          };
        }

        try {
          const response = await axios.get(
            `${API_URL}/auth/follow/status/${problem.author.id}`,
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          );

          return {
            authorId: problem.author.id,
            isFollowing: response.data.is_following,
          };
        } catch (error) {
          return {
            authorId: problem.author.id,
            isFollowing: false,
          };
        }
      });

      const results = await Promise.all(followPromises);
      const followStatusMap = {};

      results.forEach((result) => {
        if (result.authorId !== null) {
          followStatusMap[result.authorId] = result.isFollowing;
        }
      });

      setFollowStatus(followStatusMap);
    } catch (error) {
      console.error("Error fetching follow status:", error);
    }
  };

  const fetchCurrentUser = async () => {
    try {
      const token = localStorage.getItem("token");

      if (!token) return;

      const response = await axios.get(`${API_URL}/auth/me`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setCurrentUser(response.data);
    } catch (error) {
      console.error("Error fetching current user:", error);
    }
  };

  const handleVote = async (problemId, voteType) => {
    try {
      const token = localStorage.getItem("token");

      const response = await axios.post(
        `${API_URL}/auth/problems/${problemId}/vote`,
        { vote_type: voteType },
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setVoteData((prev) => ({
        ...prev,
        [problemId]: response.data,
      }));
    } catch (error) {
      console.error("Error voting:", error);
      showToast(sq ? "Vota nuk u ruajt. Provo përsëri." : "Your vote was not saved. Please try again.", "error");
    }
  };

  const handleBookmark = async (problemId) => {
    if (!checkFeatureEnabled("bookmarks_enabled")) {
      showFeatureDisabledAlert("Bookmarks");
      return;
    }

    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast(sq ? "Hyr që të ruash probleme." : "Please log in to save problems.", "error");
        return;
      }

      const isCurrentlyBookmarked = bookmarkData[problemId];

      if (isCurrentlyBookmarked) {
        try {
          await axios.delete(`${API_URL}/auth/problems/${problemId}/bookmark`, {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          });

          setBookmarkData((prev) => ({
            ...prev,
            [problemId]: false,
          }));
        } catch (deleteError) {
          if (deleteError.response?.status === 404) {
            await axios.post(
              `${API_URL}/auth/problems/${problemId}/bookmark`,
              {},
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              },
            );

            setBookmarkData((prev) => ({
              ...prev,
              [problemId]: true,
            }));
          } else {
            throw deleteError;
          }
        }
      } else {
        try {
          await axios.post(
            `${API_URL}/auth/problems/${problemId}/bookmark`,
            {},
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            },
          );

          setBookmarkData((prev) => ({
            ...prev,
            [problemId]: true,
          }));
        } catch (postError) {
          if (postError.response?.status === 400) {
            await axios.delete(
              `${API_URL}/auth/problems/${problemId}/bookmark`,
              {
                headers: {
                  Authorization: `Bearer ${token}`,
                },
              },
            );

            setBookmarkData((prev) => ({
              ...prev,
              [problemId]: false,
            }));
          } else {
            throw postError;
          }
        }
      }
    } catch (error) {
      console.error("Error toggling bookmark:", error);
      console.error("Error details:", error.response?.data);

      showToast(
        sq ? "Problemi nuk u ruajt. Provo përsëri." : "The problem was not saved. Please try again.",
        "error",
      );
    }
  };

  const handleFollowUser = async (authorId) => {
    if (!checkFeatureEnabled("following_enabled")) {
      showFeatureDisabledAlert("Following");
      return;
    }

    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast(sq ? "Hyr që të ndjekësh përdorues." : "Please log in to follow users", "error");
        return;
      }

      await axios.post(
        `${API_URL}/auth/follow/${authorId}`,
        {},
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      setFollowStatus((prev) => ({
        ...prev,
        [authorId]: true,
      }));
    } catch (error) {
      console.error("Error following user:", error);
    }
  };

  const handleUnfollowUser = async (authorId) => {
    if (!checkFeatureEnabled("following_enabled")) {
      showFeatureDisabledAlert("Following");
      return;
    }

    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast(sq ? "Hyr që të ndjekësh përdorues." : "Please log in to follow users", "error");
        return;
      }

      await axios.delete(`${API_URL}/auth/follow/${authorId}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setFollowStatus((prev) => ({
        ...prev,
        [authorId]: false,
      }));
    } catch (error) {
      console.error("Error unfollowing user:", error);
    }
  };

  const handleLocalSearch = (query) => {
    setSearchQuery(query);
    filterProblems(query);
  };

  const handleLocalAdvancedSearch = (advancedData) => {
    setSearchQuery(advancedData.query || "");
    filterProblemsAdvanced(advancedData);
  };

  const filterProblems = (query) => {
    if (!query.trim()) {
      setProblems(allProblems);
      return;
    }

    const filtered = allProblems.filter((problem) => {
      const searchTerm = query.toLowerCase();
      const title = problem.title || "";
      const description = problem.description || "";
      const tags = problem.tags || "";
      const level = problem.level || "";
      const year = problem.year ? problem.year.toString() : "";

      return (
        title.toLowerCase().includes(searchTerm) ||
        description.toLowerCase().includes(searchTerm) ||
        tags.toLowerCase().includes(searchTerm) ||
        level.toLowerCase().includes(searchTerm) ||
        year.includes(searchTerm)
      );
    });

    setProblems(filtered);
  };

  const filterProblemsAdvanced = (filters) => {
    let filtered = [...allProblems];

    if (filters.query && filters.query.trim()) {
      const searchTerm = filters.query.toLowerCase();

      filtered = filtered.filter((problem) => {
        const title = problem.title || "";
        const description = problem.description || "";
        const tags = problem.tags || "";

        return (
          title.toLowerCase().includes(searchTerm) ||
          description.toLowerCase().includes(searchTerm) ||
          tags.toLowerCase().includes(searchTerm)
        );
      });
    }

    if (filters.subjects && filters.subjects.length > 0) {
      filtered = filtered.filter((problem) =>
        filters.subjects.includes(problem.subject),
      );
    }

    if (filters.level && filters.level.trim()) {
      filtered = filtered.filter(
        (problem) =>
          problem.level &&
          problem.level.toLowerCase().includes(filters.level.toLowerCase()),
      );
    }

    if (filters.year && filters.year.trim()) {
      filtered = filtered.filter(
        (problem) =>
          problem.year && problem.year.toString().includes(filters.year),
      );
    }

    if (filters.tags && filters.tags.trim()) {
      const tagTerms = filters.tags
        .toLowerCase()
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean);

      filtered = filtered.filter(
        (problem) =>
          problem.tags &&
          tagTerms.some((term) => problem.tags.toLowerCase().includes(term)),
      );
    }

    setProblems(filtered);
  };

  const handlePageChange = (newPage) => {
    if (newPage < 1 || newPage > totalPages || newPage === currentPage) {
      return;
    }

    setSearchQuery("");
    setCurrentPage(newPage);
    fetchProblems(newPage);
  };

  const label = subjectLabel(subjectName, lang);
  const filtered = problems !== allProblems;
  const count = filtered ? problems.length : totalProblems;
  const createTo = `/create-problem?subject=${encodeURIComponent(subjectName)}&from=/subject/${encodeURIComponent(subject)}`;
  const emptyState = filtered
    ? { title: sq ? "Nuk u gjetën probleme" : "No problems found", description: sq ? "Provo një kërkim tjetër." : "Try a different search." }
    : { title: sq ? "Ende nuk ka probleme" : "No problems yet", description: sq ? `Shto të parin për lëndën ${label}.` : `Add the first one for ${label}.`, buttonText: sq ? "Shto problem" : "Add a problem", to: createTo };

  return (
    <ProblemsFrame
      title={label}
      intro={loading || loadError ? null : `${count} ${sq ? "probleme" : count === 1 ? "problem" : "problems"}`}
      subject={subjectName}
      createTo={createTo}
    >
      <SearchBar
        key={subject}
        placeholder={sq ? "Kërko në këtë faqe" : "Search this page"}
        initialQuery={searchQuery}
        searchMode="subject"
        lockedSubject={subjectName}
        onLocalSearch={handleLocalSearch}
        onAdvancedSearch={handleLocalAdvancedSearch}
      />
      {loadError && <div className="ol-status" role="alert">
        <p>{sq ? "Problemet nuk u ngarkuan. Provo përsëri." : "Could not load problems. Please try again."}</p>
        <button className="route-button" onClick={() => fetchProblems(currentPage)}>{sq ? "Provo përsëri" : "Retry"}</button>
      </div>}
      {loading && problems.length === 0 && <AnimatedLoader message={sq ? "Po ngarkohen problemet…" : "Loading problems…"} />}
      {!loading && !loadError && problems.length === 0 && <EmptyState emptyState={emptyState} />}
      {problems.length > 0 && <div className="problems-list" aria-busy={loading}>
        {problems.map((problem) => (
          <ProblemCard
            key={problem.id}
            problem={problem}
            problemHref={`/problem/${problem.id}?from=subject&subject=${encodeURIComponent(subject)}`}
            currentUser={currentUser}
            voteData={voteData}
            bookmarkData={{ [problem.id]: { isBookmarked: !!bookmarkData[problem.id] } }}
            followStatus={followStatus}
            onVote={handleVote}
            onBookmark={handleBookmark}
            onFollow={handleFollowUser}
            onUnfollow={handleUnfollowUser}
          />
        ))}
      </div>}
      {!filtered && <PaginationControls currentPage={currentPage} totalPages={totalPages} refreshing={loading} onPageChange={handlePageChange} />}
    </ProblemsFrame>
  );
}

export default SubjectPage;
