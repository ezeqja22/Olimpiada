/* eslint-disable react-hooks/exhaustive-deps */
import React, { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import axios from "axios";
import SearchBar from "./SearchBar";
import ProblemCard from "./components/feed/ProblemCard";
import "./SearchWorkspace.css";
import RoutePage from "./components/RoutePage";
import PaginationControls from "./components/feed/PaginationControls";
import { UserAvatar } from "./components/problem-detail/commentUi";
import { subjectLabel } from "./navigation";
import "./components/feed/ProblemsPage.css";
import FollowButton from "./components/FollowButton";
import { getDisplayName } from "./utils";
import { useToast } from "./components/ToastProvider";
import { competitionLabel } from "./competition";
import { useLanguage } from "./context/LanguageContext";

const API_BASE = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";

const SearchResults = () => {
  const location = useLocation();
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === "sq" ? sq : en);
  const navigate = useNavigate();

  const searchParams = useMemo(
    () => new URLSearchParams(location.search),
    [location.search],
  );

  const query = searchParams.get("q") || "";
  const category = searchParams.get("category") || "all";
  const subjects = searchParams.get("subjects") || "";
  const level = searchParams.get("level") || "";
  const competition = searchParams.get("competition") || "";
  const year = searchParams.get("year") || "";
  const tags = searchParams.get("tags") || "";

  const [searchResults, setSearchResults] = useState({
    users: [],
    problems: [],
  });
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const { showToast } = useToast();
  const [currentUser, setCurrentUser] = useState(null);
  const [voteData, setVoteData] = useState({});
  const [bookmarkData, setBookmarkData] = useState({});
  const [activeTab, setActiveTab] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    if (category === "users") {
      setActiveTab("users");
    } else if (category === "problems") {
      setActiveTab("problems");
    } else {
      setActiveTab("all");
    }
  }, [category]);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, category, subjects, level, competition, year, tags]);

  useEffect(() => {
    fetchCurrentUser();
  }, []);

  useEffect(() => {
    fetchSearchResults();
  }, [
    query,
    currentPage,
    activeTab,
    subjects,
    level,
    competition,
    year,
    tags,
    location.search,
  ]);

  const getAuthHeaders = () => {
    const token = localStorage.getItem("token");
    return {
      Authorization: `Bearer ${token}`,
    };
  };

  const fetchCurrentUser = async () => {
    try {
      const response = await axios.get(`${API_BASE}/auth/me`, {
        headers: getAuthHeaders(),
      });
      setCurrentUser(response.data);
    } catch (error) {
      console.error("Error fetching current user:", error);
    }
  };

  const fetchSearchResults = async () => {
    setLoading(true);
    setErrorMessage("");

    try {
      const urlParams = new URLSearchParams(location.search);

      const hasAdvancedParams =
        urlParams.get("subjects") ||
        urlParams.get("level") ||
        urlParams.get("competition") ||
        urlParams.get("year") ||
        urlParams.get("tags");

      let endpoint;

      if (hasAdvancedParams) {
        const params = new URLSearchParams();

        if (query && query.trim()) params.append("q", query.trim());
        if (urlParams.get("category")) {
          params.append("category", urlParams.get("category"));
        }
        if (urlParams.get("subjects")) {
          params.append("subjects", urlParams.get("subjects"));
        }
        if (urlParams.get("level")) {
          params.append("level", urlParams.get("level"));
        }
        if (urlParams.get("competition")) {
          params.append("competition", urlParams.get("competition"));
        }
        if (urlParams.get("year")) {
          params.append("year", urlParams.get("year"));
        }
        if (urlParams.get("tags")) {
          params.append("tags", urlParams.get("tags"));
        }

        params.append("page", currentPage);
        params.append("limit", "10");

        endpoint = `${API_BASE}/auth/search/advanced?${params.toString()}`;
      } else {
        endpoint = `${API_BASE}/auth/search/combined?q=${encodeURIComponent(
          query,
        )}`;
      }

      const response = await axios.get(endpoint, {
        headers: getAuthHeaders(),
      });

      if (hasAdvancedParams) {
        setSearchResults({
          users: response.data.users || [],
          problems: response.data.problems || [],
        });
        setTotalPages(response.data.total_pages || 1);

        if (response.data.problems && response.data.problems.length > 0) {
          await fetchVoteData(response.data.problems);
          await fetchBookmarkData(response.data.problems);
        }
      } else {
        const users = response.data.users || [];
        const problems = response.data.problems || [];

        setSearchResults({ users, problems });
        setTotalPages(1);

        if (problems.length > 0) {
          await fetchVoteData(problems);
          await fetchBookmarkData(problems);
        }
      }
    } catch (error) {
      console.error("Error fetching search results:", error);
      console.error("Error response:", error.response?.data);
      console.error("Error status:", error.response?.status);

      setErrorMessage(
        error.response?.data?.detail ||
          t("Provo përsëri pas pak.", "Please try again in a moment."),
      );
      setSearchResults({ users: [], problems: [] });
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  };

  const fetchVoteData = async (problemsList) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        const defaultVoteData = {};
        problemsList.forEach((problem) => {
          defaultVoteData[problem.id] = {
            like_count: 0,
            dislike_count: 0,
            user_vote: null,
          };
        });
        setVoteData(defaultVoteData);
        return;
      }

      let currentUserId = currentUser?.id || null;

      if (!currentUserId) {
        try {
          const userResponse = await axios.get(`${API_BASE}/auth/me`, {
            headers: getAuthHeaders(),
          });
          currentUserId = userResponse.data.id;
        } catch (error) {
          console.error("Error fetching current user for vote data:", error);
        }
      }

      const votePromises = problemsList.map(async (problem) => {
        const problemId = problem.id;

        try {
          const response = await axios.get(
            `${API_BASE}/auth/problems/${problemId}/votes`,
            {
              headers: getAuthHeaders(),
            },
          );

          let likeCount = 0;
          let dislikeCount = 0;
          let userVote = null;

          if (Array.isArray(response.data)) {
            response.data.forEach((vote) => {
              if (vote.vote_type === "like") {
                likeCount += 1;

                if (vote.user_id === currentUserId) {
                  userVote = "like";
                }
              }

              if (vote.vote_type === "dislike") {
                dislikeCount += 1;

                if (vote.user_id === currentUserId) {
                  userVote = "dislike";
                }
              }
            });
          }

          return {
            problemId,
            voteData: {
              like_count: likeCount,
              dislike_count: dislikeCount,
              user_vote: userVote,
            },
          };
        } catch (error) {
          console.error(
            `Error fetching vote data for problem ${problemId}:`,
            error,
          );

          return {
            problemId,
            voteData: {
              like_count: 0,
              dislike_count: 0,
              user_vote: null,
            },
          };
        }
      });

      const voteResults = await Promise.all(votePromises);
      const voteDataMap = {};

      voteResults.forEach(({ problemId, voteData }) => {
        voteDataMap[problemId] = voteData;
      });

      setVoteData(voteDataMap);
    } catch (error) {
      console.error("Error fetching vote data:", error);
    }
  };

  const fetchBookmarkData = async (problemsList) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        const defaultBookmarkData = {};
        problemsList.forEach((problem) => {
          defaultBookmarkData[problem.id] = false;
        });
        setBookmarkData(defaultBookmarkData);
        return;
      }

      const problemIds = problemsList.map((problem) => problem.id);
      const response = await axios.post(
        `${API_BASE}/auth/problems/bookmark-status`,
        problemIds,
        { headers: { ...getAuthHeaders(), "Content-Type": "application/json" } },
      );

      const convertedData = {};

      Object.keys(response.data).forEach((problemId) => {
        convertedData[problemId] = response.data[problemId].isBookmarked;
      });

      setBookmarkData(convertedData);
    } catch (error) {
      console.error("Error fetching bookmark data:", error);
      console.error("Error response:", error.response?.data);
      console.error("Error status:", error.response?.status);
    }
  };

  const handleFollowUser = async (userId) => {
    try {
      await axios.post(
        `${API_BASE}/auth/follow/${userId}`,
        {},
        {
          headers: getAuthHeaders(),
        },
      );

      fetchSearchResults();
    } catch (error) {
      console.error("Error following user:", error);
      showToast(t("Ndjekja nuk u krye", "Error following user"), "error");
    }
  };

  const handleUnfollowUser = async (userId) => {
    try {
      await axios.delete(`${API_BASE}/auth/follow/${userId}`, {
        headers: getAuthHeaders(),
      });

      fetchSearchResults();
    } catch (error) {
      console.error("Error unfollowing user:", error);
      showToast(t("Ndjekja nuk u hoq", "Error unfollowing user"), "error");
    }
  };

  const handleBookmark = async (problemId) => {
    try {
      const token = localStorage.getItem("token");

      if (!token) {
        showToast(t("Hyr në llogari për të ruajtur probleme", "Please log in to bookmark problems"), "error");
        return;
      }

      const isCurrentlyBookmarked = bookmarkData[problemId];

      if (isCurrentlyBookmarked) {
        await axios.delete(`${API_BASE}/auth/problems/${problemId}/bookmark`, {
          headers: getAuthHeaders(),
        });

        setBookmarkData((prev) => ({
          ...prev,
          [problemId]: false,
        }));
      } else {
        await axios.post(
          `${API_BASE}/auth/problems/${problemId}/bookmark`,
          {},
          {
            headers: getAuthHeaders(),
          },
        );

        setBookmarkData((prev) => ({
          ...prev,
          [problemId]: true,
        }));
      }
    } catch (error) {
      console.error("Error toggling bookmark:", error);
      showToast(
        t("Problemi nuk u ruajt: ", "Error updating bookmark: ") +
          (error.response?.data?.detail || error.message),
        "error",
      );
    }
  };

  const handleVote = async (problemId, voteType) => {
    try {
      const response = await axios.post(
        `${API_BASE}/auth/problems/${problemId}/vote`,
        { vote_type: voteType },
        {
          headers: getAuthHeaders(),
        },
      );

      setVoteData((prev) => ({
        ...prev,
        [problemId]: response.data,
      }));
    } catch (error) {
      console.error("Error voting:", error);
      showToast(t("Vlerësimi nuk u ruajt", "Error voting on problem"), "error");
    }
  };

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const users = searchResults.users || [];
  const problems = searchResults.problems || [];


  const filterChips = [
    subjects && {
      label: t("Lëndët", "Subjects"),
      value: subjects
        .split(",")
        .map((subject) => subject.trim())
        .filter(Boolean)
        .map((subject) => subjectLabel(subject, lang))
        .join(", "),
    },
    level && {
      label: t("Niveli", "Level"),
      value: level,
    },
    competition && {
      label: t("Niveli i garës", "Competition level"),
      value: competitionLabel(competition, lang),
    },
    year && {
      label: t("Viti", "Year"),
      value: year,
    },
    tags && {
      label: t("Temat", "Topics"),
      value: tags,
    },
  ].filter(Boolean);


  const tabItems = [
    {
      key: "all",
      label: t("Të gjitha", "All"),
      count: users.length + problems.length,
    },
    {
      key: "users",
      label: t("Përdorues", "People"),
      count: users.length,
    },
    {
      key: "problems",
      label: t("Probleme", "Problems"),
      count: problems.length,
    },
  ];

  const hasVisibleResults =
    (activeTab === "all" && (users.length > 0 || problems.length > 0)) ||
    (activeTab === "users" && users.length > 0) ||
    (activeTab === "problems" && problems.length > 0);

  const pageTitle = query.trim() ? t(`Rezultatet për “${query.trim()}”`, `Results for “${query.trim()}”`) : t("Kërko në Olimpiada", "Search Olimpiada");
  const shows = (tab) => !errorMessage && (activeTab === "all" || activeTab === tab);

  return <RoutePage>
    <div className="route-wrap route-body search-page">
      <h1>{pageTitle}</h1>
      <SearchBar placeholder={t("Kërko problem, përdorues ose temë", "Search problems, people or topics")} initialQuery={query} />
      {filterChips.length > 0 && <dl className="search-filters-used">{filterChips.map((chip) => <div key={chip.label}><dt>{chip.label}</dt><dd>{chip.value}</dd></div>)}</dl>}
      <nav className="route-tabs search-tabs" aria-label={t("Lloji i rezultateve", "Result types")}>{tabItems.map((tab) => <button type="button" key={tab.key} onClick={() => handleTabChange(tab.key)} aria-pressed={activeTab === tab.key}>{tab.label}{!loading && <span>{tab.count}</span>}</button>)}</nav>
      {loading ? <p role="status">{t("Duke kërkuar…", "Searching…")}</p> : <>
        {errorMessage && <div role="alert" className="problems-empty"><h2>{t("Kërkimi nuk u krye", "The search did not work")}</h2><p>{errorMessage}</p></div>}
        {shows("users") && users.length > 0 && <section><h2 className="search-heading">{t("Përdorues", "People")}</h2>{users.map((user) => <article className="search-person" key={user.id}>
          <Link to={currentUser?.id === user.id ? "/profile" : `/user/${encodeURIComponent(user.username)}`}><UserAvatar user={user} size={52} /><span><strong>{getDisplayName(user.username)}</strong><small>{user.follower_count} {user.follower_count === 1 ? t("ndjekës", "follower") : t("ndjekës", "followers")}</small></span></Link>
          {currentUser && currentUser.id !== user.id && <FollowButton isFollowing={user.is_following} onFollow={() => handleFollowUser(user.id)} onUnfollow={() => handleUnfollowUser(user.id)} size="sm" isDeletedUser={user.username?.startsWith("__deleted_user_")} />}
          {user.bio && <p>{user.bio}</p>}
        </article>)}</section>}
        {shows("problems") && problems.length > 0 && <section><h2 className="search-heading">{t("Probleme", "Problems")}</h2>{problems.map((problem) => <ProblemCard key={problem.id} problem={problem} problemHref={`/problem/${problem.id}?from=search&q=${encodeURIComponent(query)}&searchTab=${activeTab}`} currentUser={currentUser} voteData={voteData} bookmarkData={{ [problem.id]: { isBookmarked: !!bookmarkData[problem.id] } }} showFollow={false} onVote={handleVote} onBookmark={handleBookmark} />)}</section>}
        {!errorMessage && !hasVisibleResults && <div className="problems-empty"><h2>{t("Asnjë rezultat", "No results")}</h2><p>{t("Provo një fjalë tjetër ose hiq një filtër.", "Try another word or remove a filter.")}</p></div>}
        {!errorMessage && <PaginationControls currentPage={currentPage} totalPages={totalPages} onPageChange={handlePageChange} />}
      </>}
    </div>
  </RoutePage>;
};
export default SearchResults;
